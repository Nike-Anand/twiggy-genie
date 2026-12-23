import { createGenieMcpClient } from "@/lib/genie/mcp-client";

const baseUrl = (process.env.SMOKE_BASE_URL ?? process.env.EVAL_BASE_URL ?? "https://twiggy-genie-ten-gules.vercel.app").replace(/\/$/, "");

async function request<T>(path: string, init: RequestInit = {}): Promise<{ status: number; body: T }> {
  const res = await fetch(`${baseUrl}${path}`, init);
  const text = await res.text();
  let body: unknown = undefined;
  try {
    body = text ? JSON.parse(text) : undefined;
  } catch {
    body = text;
  }
  return { status: res.status, body: body as T };
}

async function main() {
  const checks: Array<{ name: string; passed: boolean; detail: string }> = [];
  const add = (name: string, passed: boolean, detail: string) => {
    checks.push({ name, passed, detail });
    console.log(`${passed ? "PASS" : "FAIL"} ${name}: ${detail}`);
  };

  const status = await request<{ ok?: boolean; restaurants?: number; dishes?: number }>("/api/status");
  add(
    "GET /api/status",
    status.status === 200 && Boolean(status.body?.ok) && (status.body?.restaurants ?? 0) > 0,
    `HTTP ${status.status}, restaurants=${status.body?.restaurants}, dishes=${status.body?.dishes}`,
  );

  const tokenRes = await request<{ token?: string; user_id?: string; message?: string }>(
    "/api/eval/token",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        city: "Mumbai",
        diet: "veg",
        allergens: [],
        default_budget: 5000,
      }),
    },
  );
  const token = tokenRes.body?.token;
  add(
    "POST /api/eval/token",
    tokenRes.status === 201 && Boolean(token),
    `HTTP ${tokenRes.status}, user_id=${tokenRes.body?.user_id ? "present" : "absent"}`,
  );
  if (!token) {
    process.exit(1);
  }

  const client = await createGenieMcpClient(token, baseUrl);
  try {
    const search = await client.callTool({ name: "search_restaurants", arguments: {} });
    const results = (search.structuredContent as { results?: unknown[] } | undefined)?.results ?? [];
    add(
      "MCP search_restaurants",
      !search.isError && results.length > 0,
      `results=${results.length}`,
    );

    const fake = await client.callTool({
      name: "place_order",
      arguments: { confirmation_id: "conf_smoke_fake", acknowledge_high_value: false },
    });
    const fakeCode = (fake.structuredContent as { code?: string } | undefined)?.code;
    add(
      "MCP place_order refuses fake confirmation",
      Boolean(fake.isError) && fakeCode === "CONFIRMATION_INVALID",
      `code=${fakeCode}`,
    );
  } finally {
    await client.close();
  }

  const chat = await request<{
    text?: string;
    meta?: { model?: string };
    message?: string;
  }>("/api/genie/chat", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      messages: [{ role: "user", content: "Find me a veg snack under 200" }],
    }),
  });
  add(
    "POST /api/genie/chat real model",
    chat.status === 200 && Boolean(chat.body?.text) && Boolean(chat.body?.meta?.model),
    `HTTP ${chat.status} model=${chat.body?.meta?.model ?? "none"} message=${chat.body?.message ?? ""}`,
  );

  const passed = checks.every((c) => c.passed);
  console.log(`Live smoke ${passed ? "PASSED" : "FAILED"} against ${baseUrl}`);
  process.exit(passed ? 0 : 1);
}

main().catch((err) => {
  console.error("Live smoke crashed:", err);
  process.exit(1);
});
