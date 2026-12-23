import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/api/error";
import { requireUserId } from "@/lib/auth/session";
import { createBearerToken } from "@/lib/auth/token";
import { now as currentTime } from "@/lib/clock";
import { addCartAllergens, getCart } from "@/lib/domain/cart";
import { runGenieModel } from "@/lib/genie/agent";
import { classifyYes, extractSessionAllergens } from "@/lib/genie/classifier";
import {
  buildGenieModelTools,
  callPlaceOrderViaMcp,
  createGenieMcpClient,
  type ToolTraceEntry,
} from "@/lib/genie/mcp-client";
import {
  clearPendingCheckout,
  getOrCreateGenieSession,
  setPendingCheckout,
  type PendingCheckout,
} from "@/lib/genie/session-store";

export const maxDuration = 60;

const ChatSchema = z.object({
  session_id: z.string().uuid().optional(),
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().min(1),
      }),
    )
    .min(1),
});

export async function POST(req: Request) {
  try {
    const userId = await requireUserId(req);
    const body = ChatSchema.parse(await req.json());
    const session = await getOrCreateGenieSession(userId, body.session_id);
    const lastMsg = body.messages[body.messages.length - 1];

    const origin = new URL(req.url).origin;
    const token = await createBearerToken(userId, 1);
    const mcpClient = await createGenieMcpClient(token, origin);

    try {
      // Deterministic approval gate for typed "yes"
      if (lastMsg.role === "user" && classifyYes(lastMsg.content) && session.pendingCheckout) {
        const pending = session.pendingCheckout;
        const currentCart = await getCart(userId);

        if (currentCart.version !== pending.cart_version) {
          await clearPendingCheckout(userId, session.id);
        } else if (new Date(pending.expires_at).getTime() <= currentTime().getTime()) {
          // Expired: re-run preview_order and show card again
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
            return NextResponse.json({
              session_id: session.id,
              text: "Your previous preview expired. I've generated a fresh preview—please confirm to place your order.",
              traces: [],
              pending_checkout: refreshed,
              order: null,
            });
          }
        } else if (pending.needs_high_value_ack) {
          return NextResponse.json({
            session_id: session.id,
            text: `This order is ₹${pending.total} (over ₹2,000). Please tick the high-value acknowledgement box on the preview card and click Confirm.`,
            traces: [],
            pending_checkout: pending,
            order: null,
          });
        } else {
          const placed = await callPlaceOrderViaMcp(mcpClient, pending.confirmation_id, false);
          if (placed.ok) {
            await clearPendingCheckout(userId, session.id);
            return NextResponse.json({
              session_id: session.id,
              text: `Order ${placed.order.id} placed! Status: ${placed.order.status}.`,
              traces: [
                {
                  tool: "place_order",
                  input: { confirmation_id: pending.confirmation_id },
                  resultCode: "OK",
                  durationMs: 0,
                },
              ],
              pending_checkout: null,
              order: placed.order,
            });
          }
          return NextResponse.json({
            session_id: session.id,
            text: `Could not place order: ${placed.code} (${placed.message})`,
            traces: [],
            pending_checkout: null,
            order: null,
          });
        }
      }

      // Extract session allergens from user message and persist on cart
      const sessionAllergens =
        lastMsg.role === "user" ? extractSessionAllergens(lastMsg.content) : [];
      if (sessionAllergens.length > 0) {
        await addCartAllergens(userId, sessionAllergens);
      }

      const traces: ToolTraceEntry[] = [];
      let latestPending: PendingCheckout | null = session.pendingCheckout;

      const tools = buildGenieModelTools(mcpClient, {
        sessionAllergens,
        traces,
        onPreview: async (preview, cartVersion) => {
          latestPending = {
            confirmation_id: preview.confirmation_id,
            cart_version: cartVersion,
            total: preview.total,
            needs_high_value_ack: preview.needs_high_value_ack,
            expires_at: preview.expires_at,
            preview,
          };
          await setPendingCheckout(userId, session.id, latestPending);
        },
        onCartMutated: async () => {
          latestPending = null;
          await clearPendingCheckout(userId, session.id);
        },
      });

      const turn = await runGenieModel({
        messages: body.messages,
        tools,
      });

      return NextResponse.json({
        session_id: session.id,
        text: turn.text,
        traces,
        pending_checkout: latestPending,
        order: null,
        meta: {
          model: turn.modelUsed,
          latencyMs: turn.latencyMs,
          usage: turn.usage,
        },
      });
    } finally {
      await mcpClient.close();
    }
  } catch (err) {
    return handleApiError(err);
  }
}
