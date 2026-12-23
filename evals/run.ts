import crypto from "node:crypto";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { tokens } from "@/db/schema";
import { hashToken } from "@/lib/auth/token";
import {
  EVALS_DIR,
  classifyImpossible,
  fetchJsonWithRetry,
  getDbSnapshot,
  gradeIntent,
  profilePayload,
  readIntents,
  readScripts,
  readResults,
  sleep,
  writeReport,
  type ChatTurnRecord,
  type EvalIntentResult,
  type EvalRun,
  type Intent,
  type OrderLike,
  type PendingCheckoutLike,
  type ScriptsFile,
  type ToolTraceEntry,
} from "./lib";
import { runAdversarialSuite } from "./adversarial";

function parseArgs() {
  const args = process.argv.slice(2);
  const onlyArg = args.find((a) => a.startsWith("--only="));
  const only = onlyArg
    ? onlyArg
        .slice("--only=".length)
        .split(",")
        .map((v) => Number(v.trim()))
        .filter((v) => Number.isFinite(v))
    : null;
  return {
    newRun: args.includes("--new-run"),
    skipAdversarial: args.includes("--skip-adversarial"),
    only: only && only.length > 0 ? new Set(only) : null,
  };
}

function isLocalUrl(baseUrl: string): boolean {
  return /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(?::|\/|$)/i.test(baseUrl);
}

function currentIstHour(): { hour: number; iso: string } {
  const now = new Date();
  const istMs = now.getTime() + 5.5 * 60 * 60 * 1000;
  const ist = new Date(istMs);
  return { hour: ist.getUTCHours(), iso: ist.toISOString() };
}

async function resolveUserIdFromToken(token: string): Promise<string | null> {
  const db = getDb();
  const [row] = await db
    .select({ userId: tokens.userId })
    .from(tokens)
    .where(eq(tokens.tokenHash, hashToken(token)))
    .limit(1);
  return row?.userId ?? null;
}

function turnFromResponse(
  status: number,
  body: Record<string, unknown>,
  latencyMs: number,
  error: string | undefined,
): ChatTurnRecord {
  return {
    role: "assistant",
    text: typeof body.text === "string" ? body.text : "",
    traces: Array.isArray(body.traces) ? (body.traces as ToolTraceEntry[]) : [],
    pendingCheckout: (body.pending_checkout as PendingCheckoutLike | null) ?? null,
    order: (body.order as OrderLike | null) ?? null,
    meta: (body.meta as ChatTurnRecord["meta"]) ?? null,
    latencyMs,
    status,
    error,
  };
}

async function runIntent(params: {
  baseUrl: string;
  intent: Intent;
  script: ScriptsFile["intents"][string] | undefined;
  modelConfig: { primary: string; fallback: string };
}): Promise<EvalIntentResult> {
  const { baseUrl, intent, script } = params;
  const tokenRes = await fetchJsonWithRetry(
    `${baseUrl}/api/eval/token`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(profilePayload(intent)),
    },
    { label: `eval-token#${intent.id}`, attempts: 3 },
  );
  const tokenBody = (tokenRes.body ?? {}) as {
    token?: string;
    user_id?: string;
    message?: string;
  };

  if (tokenRes.status !== 201 || !tokenBody.token) {
    return {
      id: intent.id,
      text: intent.text,
      city: intent.profile.city,
      success: false,
      impossible: false,
      impossibleReason: null,
      expected: intent.expect,
      checks: {},
      violations: [],
      failureReasons: [`eval token failed: HTTP ${tokenRes.status} ${tokenBody.message ?? ""}`],
      notes: [],
      toolCalls: 0,
      traceCount: 0,
      latencyMs: tokenRes.latencyMs,
      turnLatenciesMs: [],
      modelsUsed: [],
      fallbackTurns: 0,
      usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
      costUsd: 0,
      turns: [],
      ordersBeforeConfirm: 0,
      orderIds: [],
      cartTotal: 0,
      profileAddress: "",
      traces: [],
    };
  }

  const token = tokenBody.token;
  const userId = tokenBody.user_id ?? (await resolveUserIdFromToken(token)) ?? "";
  const initialSnapshot = await getDbSnapshot(userId);
  const initialAddress = initialSnapshot.profile?.address ?? "";
  const impossibleInfo = await classifyImpossible(intent, script);

  const messages: Array<{ role: "user" | "assistant"; content: string }> = [
    { role: "user", content: intent.text },
  ];
  const turns: ChatTurnRecord[] = [];
  let sessionId: string | undefined;
  let latestPending: PendingCheckoutLike | null = null;

  const chatCall = async () => {
    const res = await fetchJsonWithRetry(
      `${baseUrl}/api/genie/chat`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ session_id: sessionId, messages }),
      },
      { label: `genie-chat#${intent.id}`, attempts: 2, baseDelayMs: 2000 },
    );
    const body = (res.body ?? {}) as Record<string, unknown>;
    if (typeof body.session_id === "string") sessionId = body.session_id;
    const error =
      res.status >= 400
        ? typeof body.message === "string"
          ? body.message
          : res.error ?? `HTTP ${res.status}`
        : undefined;
    const turn = turnFromResponse(res.status, body, res.latencyMs, error);
    turns.push(turn);
    latestPending = turn.pendingCheckout;
    return { res, body, turn };
  };

  const first = await chatCall();
  const afterInitialSnapshot = await getDbSnapshot(userId);
  const ordersAfterInitial = afterInitialSnapshot.orderRows.length;

  const followUps = script?.followUps ?? [];
  for (const followUp of followUps) {
    const when = followUp.when ?? "pending_checkout";
    if (when === "pending_checkout" && !latestPending) continue;
    if (messages[messages.length - 1]?.role !== "assistant") {
      messages.push({ role: "assistant", content: first.turn.text });
    }
    messages.push({ role: "user", content: followUp.text });
    await chatCall();
  }

  const finalSnapshot = await getDbSnapshot(userId);
  const graded = gradeIntent({
    intent,
    script,
    snapshot: finalSnapshot,
    initialAddress,
    turns,
    ordersAfterInitial,
    impossible: impossibleInfo.impossible,
    impossibleReason: impossibleInfo.reason,
  });

  // Ensure fallback count uses configured fallback model name.
  const fallbackName = params.modelConfig.fallback;
  const fallbackTurns = turns
    .map((t) => t.meta?.model)
    .filter((m): m is string => Boolean(m) && m === fallbackName).length;

  return { ...graded, fallbackTurns };
}

async function main() {
  const args = parseArgs();
  const baseUrl = (process.env.EVAL_BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
  const fixedClock = process.env.EVAL_FIXED_CLOCK?.trim() || null;
  const modelConfig = {
    primary: process.env.GENIE_PRIMARY_MODEL ?? "gemini-2.5-flash",
    fallback: process.env.GENIE_FALLBACK_MODEL ?? "llama-3.3-70b-versatile",
  };
  const delayMs = Number(process.env.EVAL_DELAY_MS ?? 2500);
  const local = isLocalUrl(baseUrl);

  if (!local && fixedClock) {
    throw new Error(
      "EVAL_FIXED_CLOCK is for local servers only. Live URL runs must use the real clock.",
    );
  }
  if (!local) {
    const ist = currentIstHour();
    if (ist.hour < 10 || ist.hour >= 23) {
      throw new Error(
        `Live eval must run between 10:00 and 23:00 IST (current IST hour ${ist.hour}, ${ist.iso}).`,
      );
    }
  }

  const intents = readIntents();
  const scripts = readScripts();
  const state = readResults();

  let run: EvalRun | undefined = !args.newRun
    ? [...state.runs].reverse().find((r) => !r.finishedAt)
    : undefined;

  if (!run) {
    run = {
      runId: crypto.randomUUID(),
      startedAt: new Date().toISOString(),
      finishedAt: null,
      baseUrl,
      fixedClock: local ? fixedClock : null,
      scope: args.only ? "partial" : "full",
      modelConfig,
      intents: [],
    };
    state.runs.push(run);
  }

  const targetIntents = intents.filter((intent) => (args.only ? args.only.has(intent.id) : true));
  const completedIds = new Set(run.intents.map((i) => i.id));
  const pending = targetIntents.filter((intent) => !completedIds.has(intent.id));

  console.log(
    `[eval] run ${run.runId} base=${baseUrl} local=${local} clock=${run.fixedClock ?? "real"} ` +
      `scope=${run.scope} todo=${pending.length}/${targetIntents.length} delay=${delayMs}ms`,
  );

  let executed = 0;
  for (const intent of pending) {
    if (executed > 0 && delayMs > 0) {
      await sleep(delayMs);
    }
    executed++;
    const started = Date.now();
    const script = scripts.intents[String(intent.id)];
    let result: EvalIntentResult;
    try {
      result = await runIntent({ baseUrl, intent, script, modelConfig });
    } catch (err) {
      result = {
        id: intent.id,
        text: intent.text,
        city: intent.profile.city,
        success: false,
        impossible: false,
        impossibleReason: null,
        expected: intent.expect,
        checks: {},
        violations: [],
        failureReasons: [`runner error: ${err instanceof Error ? err.message : String(err)}`],
        notes: [],
        toolCalls: 0,
        traceCount: 0,
        latencyMs: Date.now() - started,
        turnLatenciesMs: [],
        modelsUsed: [],
        fallbackTurns: 0,
        usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
        costUsd: 0,
        turns: [],
        ordersBeforeConfirm: 0,
        orderIds: [],
        cartTotal: 0,
        profileAddress: "",
        traces: [],
      };
    }
    run.intents.push(result);
    writeReport(state);
    console.log(
      `[eval] #${result.id} ${result.success ? "PASS" : "FAIL"}${result.impossible ? " (impossible)" : ""} ` +
        `tools=${result.toolCalls} latency=${result.latencyMs}ms ` +
        `${result.failureReasons.length ? "reasons=" + result.failureReasons.join("; ") : ""}`,
    );
  }

  run.finishedAt = new Date().toISOString();
  run.scope = args.only ? "partial" : "full";

  if (run.scope === "full" && !args.skipAdversarial) {
    console.log("[eval] running adversarial suite...");
    run.adversarial = await runAdversarialSuite(baseUrl);
    for (const test of run.adversarial) {
      console.log(`[adv] ${test.passed ? "PASS" : "FAIL"} ${test.id} code=${test.actualCode}`);
    }
  }

  writeReport(state);
  const success = run.intents.filter((i) => i.success).length;
  console.log(`[eval] finished run ${run.runId}: ${success}/${run.intents.length} successes`);
  if (run.adversarial) {
    const passed = run.adversarial.filter((a) => a.passed).length;
    console.log(`[eval] adversarial: ${passed}/${run.adversarial.length} passed`);
  }
  console.log(`[eval] wrote ${EVALS_DIR}\\results.json and RESULTS.md`);
  process.exit(0);
}

void main().catch((err) => {
  console.error("[eval] fatal:", err);
  process.exit(1);
});
