import { getDb } from "@/db";
import { auditLog } from "@/db/schema";

export async function recordAuditLog(params: {
  userId: string;
  tool: string;
  resultCode: string;
  latencyMs: number;
}): Promise<void> {
  try {
    const db = getDb();
    await db.insert(auditLog).values({
      userId: params.userId,
      tool: params.tool,
      resultCode: params.resultCode,
      latencyMs: Math.max(0, Math.round(params.latencyMs)),
    });
  } catch (err) {
    console.error("Audit log insert failed:", err);
  }
}
