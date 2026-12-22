import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { genieSessions } from "@/db/schema";
import { DomainError } from "@/lib/domain/errors";
import type { PreviewOrderResult } from "@/lib/domain/confirmation";

export interface PendingCheckout {
  confirmation_id: string;
  cart_version: number;
  total: number;
  needs_high_value_ack: boolean;
  expires_at: string;
  preview: PreviewOrderResult;
}

export async function getOrCreateGenieSession(
  userId: string,
  sessionId?: string,
): Promise<{ id: string; pendingCheckout: PendingCheckout | null }> {
  const db = getDb();
  if (sessionId) {
    const [existing] = await db
      .select()
      .from(genieSessions)
      .where(eq(genieSessions.id, sessionId))
      .limit(1);

    if (!existing || existing.userId !== userId) {
      throw new DomainError("NOT_FOUND", "Session not found", 404);
    }

    return {
      id: existing.id,
      pendingCheckout: (existing.pendingCheckout as PendingCheckout | null) ?? null,
    };
  }

  const [created] = await db
    .insert(genieSessions)
    .values({ userId, pendingCheckout: null })
    .returning();

  return { id: created.id, pendingCheckout: null };
}

export async function setPendingCheckout(
  userId: string,
  sessionId: string,
  pending: PendingCheckout,
): Promise<void> {
  const db = getDb();
  await db
    .update(genieSessions)
    .set({ pendingCheckout: pending, updatedAt: new Date() })
    .where(and(eq(genieSessions.id, sessionId), eq(genieSessions.userId, userId)));
}

export async function clearPendingCheckout(userId: string, sessionId: string): Promise<void> {
  const db = getDb();
  await db
    .update(genieSessions)
    .set({ pendingCheckout: null, updatedAt: new Date() })
    .where(and(eq(genieSessions.id, sessionId), eq(genieSessions.userId, userId)));
}
