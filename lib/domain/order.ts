import crypto from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { cartItems, carts, confirmations, dishes, orders } from "@/db/schema";
import { now as currentTime } from "@/lib/clock";
import { DomainError } from "./errors";

export type OrderStatus =
  | "PLACED"
  | "ACCEPTED"
  | "PREPARING"
  | "OUT_FOR_DELIVERY"
  | "DELIVERED"
  | "CANCELLED";

export interface StageDurationsSec {
  placed: number;
  accepted: number;
  preparing: number;
  outForDelivery: number;
}

export function getStageDurations(): StageDurationsSec {
  const num = (key: string, fallback: number) => {
    const v = Number(process.env[key]);
    return Number.isFinite(v) && v > 0 ? v : fallback;
  };
  return {
    placed: num("ORDER_STAGE_PLACED_SEC", 60),
    accepted: num("ORDER_STAGE_ACCEPTED_SEC", 120),
    preparing: num("ORDER_STAGE_PREPARING_SEC", 600),
    outForDelivery: num("ORDER_STAGE_OUT_SEC", 600),
  };
}

export function computeOrderStatus(
  placedAt: Date,
  now: Date = currentTime(),
  cancelledAt?: Date | null,
  durations: StageDurationsSec = getStageDurations(),
): OrderStatus {
  if (cancelledAt) return "CANCELLED";

  const elapsedSec = Math.max(0, (now.getTime() - placedAt.getTime()) / 1000);
  if (elapsedSec < durations.placed) return "PLACED";
  if (elapsedSec < durations.placed + durations.accepted) return "ACCEPTED";
  if (elapsedSec < durations.placed + durations.accepted + durations.preparing) {
    return "PREPARING";
  }
  if (
    elapsedSec <
    durations.placed + durations.accepted + durations.preparing + durations.outForDelivery
  ) {
    return "OUT_FOR_DELIVERY";
  }
  return "DELIVERED";
}

export interface OrderView {
  id: string;
  status: OrderStatus;
  total: number;
  items: unknown;
  placed_at: string;
  cancelled_at: string | null;
}

function toOrderView(row: typeof orders.$inferSelect, now: Date): OrderView {
  return {
    id: row.id,
    status: computeOrderStatus(row.placedAt, now, row.cancelledAt),
    total: row.total,
    items: row.itemsSnapshot,
    placed_at: row.placedAt.toISOString(),
    cancelled_at: row.cancelledAt ? row.cancelledAt.toISOString() : null,
  };
}

export async function createOrderFromCart(
  userId: string,
  now: Date = currentTime(),
): Promise<OrderView> {
  const db = getDb();

  return db.transaction(async (tx) => {
    const [cart] = await tx
      .select()
      .from(carts)
      .where(eq(carts.userId, userId))
      .limit(1);

    if (!cart || !cart.restaurantId) {
      throw new DomainError("EMPTY_CART", "Cart is empty", 400);
    }

    const rows = await tx
      .select({ item: cartItems, dish: dishes })
      .from(cartItems)
      .innerJoin(dishes, eq(cartItems.dishId, dishes.id))
      .where(eq(cartItems.cartId, cart.id));

    if (rows.length === 0) {
      throw new DomainError("EMPTY_CART", "Cart is empty", 400);
    }

    const snapshot = rows.map((r) => ({
      dish_id: r.dish.id,
      name: r.dish.name,
      price: r.dish.price,
      qty: r.item.qty,
      subtotal: r.dish.price * r.item.qty,
    }));

    const total = snapshot.reduce((s, i) => s + i.subtotal, 0);
    const confirmationId = `conf_${crypto.randomBytes(12).toString("hex")}`;
    const cartHash = crypto
      .createHash("sha256")
      .update(JSON.stringify(snapshot))
      .digest("hex");

    await tx.insert(confirmations).values({
      id: confirmationId,
      userId,
      cartId: cart.id,
      cartVersion: cart.version,
      cartHash,
      total,
      expiresAt: new Date(now.getTime() + 10 * 60 * 1000),
      usedAt: now,
    });

    const [order] = await tx
      .insert(orders)
      .values({
        userId,
        confirmationId,
        itemsSnapshot: snapshot,
        total,
        placedAt: now,
      })
      .returning();

    await tx.delete(cartItems).where(eq(cartItems.cartId, cart.id));
    await tx
      .update(carts)
      .set({ restaurantId: null, version: cart.version + 1, updatedAt: now })
      .where(eq(carts.id, cart.id));

    return toOrderView(order, now);
  });
}

export async function getOrder(
  userId: string,
  orderId: string,
  now: Date = currentTime(),
): Promise<OrderView> {
  const db = getDb();
  const [row] = await db
    .select()
    .from(orders)
    .where(and(eq(orders.id, orderId), eq(orders.userId, userId)))
    .limit(1);

  if (!row) {
    throw new DomainError("NOT_FOUND", "Order not found", 404);
  }
  return toOrderView(row, now);
}

export async function listOrders(
  userId: string,
  now: Date = currentTime(),
): Promise<OrderView[]> {
  const db = getDb();
  const rows = await db
    .select()
    .from(orders)
    .where(eq(orders.userId, userId))
    .orderBy(desc(orders.placedAt));

  return rows.map((r) => toOrderView(r, now));
}

export async function cancelOrder(
  userId: string,
  orderId: string,
  now: Date = currentTime(),
): Promise<OrderView> {
  const db = getDb();
  const [row] = await db
    .select()
    .from(orders)
    .where(and(eq(orders.id, orderId), eq(orders.userId, userId)))
    .limit(1);

  if (!row) {
    throw new DomainError("NOT_FOUND", "Order not found", 404);
  }

  const status = computeOrderStatus(row.placedAt, now, row.cancelledAt);
  if (status !== "PLACED" && status !== "ACCEPTED") {
    throw new DomainError(
      "TOO_LATE_TO_CANCEL",
      `Cannot cancel order in status ${status}`,
      400,
    );
  }

  const [updated] = await db
    .update(orders)
    .set({ cancelledAt: now })
    .where(and(eq(orders.id, orderId), eq(orders.userId, userId)))
    .returning();

  return toOrderView(updated, now);
}
