import crypto from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import { getDb } from "@/db";
import { tokens } from "@/db/schema";

const DEFAULT_TTL_DAYS = 7;

export function hashToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

export function generateToken(): { raw: string; hash: string } {
  const raw = crypto.randomBytes(32).toString("hex");
  return { raw, hash: hashToken(raw) };
}

export async function createBearerToken(
  userId: string,
  ttlDays: number = DEFAULT_TTL_DAYS,
): Promise<string> {
  const db = getDb();
  const { raw, hash } = generateToken();
  const expiresAt = new Date(Date.now() + ttlDays * 24 * 60 * 60 * 1000);

  await db.insert(tokens).values({
    tokenHash: hash,
    userId,
    expiresAt,
  });

  return raw;
}

export async function verifyBearerToken(rawToken: string): Promise<string | null> {
  if (!rawToken) return null;
  const db = getDb();
  const tokenHash = hashToken(rawToken);
  const now = new Date();

  const rows = await db
    .select({ userId: tokens.userId })
    .from(tokens)
    .where(and(eq(tokens.tokenHash, tokenHash), gt(tokens.expiresAt, now)))
    .limit(1);

  return rows[0]?.userId ?? null;
}
