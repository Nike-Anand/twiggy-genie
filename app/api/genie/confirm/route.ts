import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/api/error";
import { requireUserId } from "@/lib/auth/session";
import { createBearerToken } from "@/lib/auth/token";
import { now as currentTime } from "@/lib/clock";
import { getCart } from "@/lib/domain/cart";
import { DomainError } from "@/lib/domain/errors";
import { callPlaceOrderViaMcp, createGenieMcpClient } from "@/lib/genie/mcp-client";
import {
  clearPendingCheckout,
  getOrCreateGenieSession,
  setPendingCheckout,
  type PendingCheckout,
} from "@/lib/genie/session-store";

export const maxDuration = 60;

const ConfirmSchema = z.object({
  session_id: z.string().uuid(),
  action: z.enum(["confirm", "cancel"]),
  acknowledge_high_value: z.boolean().optional(),
});

export async function POST(req: Request) {
  try {
    const userId = await requireUserId(req);
    const body = ConfirmSchema.parse(await req.json());
    const session = await getOrCreateGenieSession(userId, body.session_id);

    if (body.action === "cancel") {
      await clearPendingCheckout(userId, session.id);
      return NextResponse.json({ ok: true, cancelled: true });
    }

    const pending = session.pendingCheckout;
    if (!pending) {
      throw new DomainError("CONFIRMATION_INVALID", "No pending checkout to confirm", 400);
    }

    if (pending.needs_high_value_ack && body.acknowledge_high_value !== true) {
      throw new DomainError(
        "HIGH_VALUE_ACK_REQUIRED",
        "High-value order (> ₹2,000) requires explicit acknowledgement",
        400,
      );
    }

    const origin = new URL(req.url).origin;
    const token = await createBearerToken(userId, 1);
    const mcpClient = await createGenieMcpClient(token, origin);

    try {
      // Check expiry: if expired, re-run preview_order and return refreshed preview
      if (new Date(pending.expires_at).getTime() <= currentTime().getTime()) {
        const currentCart = await getCart(userId);
        const previewRes = await mcpClient.callTool({
          name: "preview_order",
          arguments: {},
        });
        if (!previewRes.isError && previewRes.structuredContent) {
          const p = previewRes.structuredContent as unknown as PendingCheckout["preview"];
          const refreshed: PendingCheckout = {
            confirmation_id: p.confirmation_id,
            cart_version: currentCart.version,
            total: p.total,
            needs_high_value_ack: p.needs_high_value_ack,
            expires_at: p.expires_at,
            preview: p,
          };
          await setPendingCheckout(userId, session.id, refreshed);
          return NextResponse.json(
            { ok: false, expired: true, pending_checkout: refreshed },
            { status: 409 },
          );
        }
      }

      const placed = await callPlaceOrderViaMcp(
        mcpClient,
        pending.confirmation_id,
        body.acknowledge_high_value === true,
      );

      if (!placed.ok) {
        throw new DomainError(placed.code, placed.message, 400);
      }

      await clearPendingCheckout(userId, session.id);
      return NextResponse.json({ ok: true, order: placed.order });
    } finally {
      await mcpClient.close();
    }
  } catch (err) {
    return handleApiError(err);
  }
}
