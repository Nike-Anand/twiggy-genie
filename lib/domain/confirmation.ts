import crypto from "node:crypto";
import { and, eq, gt, isNull } from "drizzle-orm";
import { getDb } from "@/db";
import { cartItems, carts, confirmations, dishes, orders, restaurants } from "@/db/schema";
import { getProfile } from "@/lib/auth/profile";
import { now as currentTime } from "@/lib/clock";
import { DomainError } from "./errors";
import { computeEtaMinutes } from "./eta";
import type { OrderView } from "./order";
import { computeOrderStatus } from "./order";
import { checkDish, isRestaurantOpen, normalizeAllergens } from "./policy";

const CONFIRMATION_TTL_MS = 5 * 60 * 1000;
const HIGH_VALUE_THRESHOLD = 2000;

export interface PreviewItem {
  dish_id: string;
  name: string;
  price: number;
  qty: number;
  subtotal: number;
}

export interface SafetyReceipt {
  diet: string;
  allergen_checks: string[];
  checks_passed: boolean;
  excluded_count: number;
  excluded_by_reason: Record<string, number>;
}

export interface PreviewOrderResult {
  confirmation_id: string;
  expires_at: string;
  items: PreviewItem[];
  total: number;
  eta_minutes: number;
  needs_high_value_ack: boolean;
  safety_receipt: SafetyReceipt;
}

function computeCartHash(items: Array<{ dish_id: string; qty: number; price: number }>): string {
  const sorted = [...items].sort((a, b) => a.dish_id.localeCompare(b.dish_id));
  return crypto.createHash("sha256").update(JSON.stringify(sorted)).digest("hex");
}

export async function previewOrder(
  userId: string,
  options: { budget?: number } = {},
  now: Date = currentTime(),
): Promise<PreviewOrderResult> {
  const db = getDb();
  const profile = await getProfile(userId);
  if (!profile) {
    throw new DomainError("PROFILE_NOT_FOUND", "Profile not found", 404);
  }

  const [cart] = await db
    .select()
    .from(carts)
    .where(eq(carts.userId, userId))
    .limit(1);

  if (!cart || !cart.restaurantId) {
    throw new DomainError("EMPTY_CART", "Cart is empty", 400);
  }

  const rows = await db
    .select({ item: cartItems, dish: dishes })
    .from(cartItems)
    .innerJoin(dishes, eq(cartItems.dishId, dishes.id))
    .where(eq(cartItems.cartId, cart.id));

  if (rows.length === 0) {
    throw new DomainError("EMPTY_CART", "Cart is empty", 400);
  }

  const [restaurant] = await db
    .select()
    .from(restaurants)
    .where(eq(restaurants.id, cart.restaurantId))
    .limit(1);

  if (!restaurant) {
    throw new DomainError("NOT_FOUND", "Restaurant not found", 404);
  }

  const openStatus = isRestaurantOpen(
    { isOpen: restaurant.isOpen, openHours: restaurant.openHours },
    now,
  );
  if (!openStatus.open) {
    throw new DomainError("RESTAURANT_CLOSED", "Restaurant is currently closed", 400, {
      next_open_time: openStatus.nextOpenTime,
    });
  }

  const combinedAllergens = [...profile.allergens, ...cart.extraAllergens];
  for (const r of rows) {
    const policy = checkDish(
      {
        name: r.dish.name,
        vegType: r.dish.vegType,
        jainFriendly: r.dish.jainFriendly,
        allergens: r.dish.allergens,
      },
      {
        diet: profile.diet,
        profileAllergens: profile.allergens,
        sessionAllergens: cart.extraAllergens,
      },
    );
    if (!policy.ok) {
      const primary = policy.reasons[0];
      throw new DomainError(primary, `Dish "${r.dish.name}" blocked by policy: ${primary}`, 400, {
        reasons: policy.reasons,
      });
    }
  }

  const items: PreviewItem[] = rows.map((r) => ({
    dish_id: r.dish.id,
    name: r.dish.name,
    price: r.dish.price,
    qty: r.item.qty,
    subtotal: r.dish.price * r.item.qty,
  }));

  const total = items.reduce((s, i) => s + i.subtotal, 0);
  const budget = options.budget ?? cart.budget ?? profile.defaultBudget;

  if (budget > 0 && total > budget) {
    const restDishes = await db
      .select()
      .from(dishes)
      .where(eq(dishes.restaurantId, restaurant.id));
    const cheaper = restDishes
      .filter((d) => d.price <= budget)
      .sort((a, b) => a.price - b.price)[0];

    throw new DomainError("OVER_BUDGET", `Cart total ${total} exceeds budget ${budget}`, 400, {
      total,
      budget,
      ...(cheaper
        ? { cheaper_suggestion: { dish_id: cheaper.id, name: cheaper.name, price: cheaper.price } }
        : {}),
    });
  }

  const etaMinutes = computeEtaMinutes(
    rows.map((r) => r.dish.prepMinutes),
    profile.lat,
    profile.lng,
    restaurant.lat,
    restaurant.lng,
  );

  // Void any earlier unused confirmation for this user
  await db
    .update(confirmations)
    .set({ usedAt: now })
    .where(and(eq(confirmations.userId, userId), isNull(confirmations.usedAt)));

  const confirmationId = `conf_${crypto.randomBytes(16).toString("hex")}`;
  const expiresAt = new Date(now.getTime() + CONFIRMATION_TTL_MS);
  const cartHash = computeCartHash(items);

  await db.insert(confirmations).values({
    id: confirmationId,
    userId,
    cartId: cart.id,
    cartVersion: cart.version,
    cartHash,
    total,
    expiresAt,
  });

  const { tokens } = normalizeAllergens(combinedAllergens);
  const allergenChecks = Array.from(tokens).map((t) => `no listed ${t}`);

  return {
    confirmation_id: confirmationId,
    expires_at: expiresAt.toISOString(),
    items,
    total,
    eta_minutes: etaMinutes,
    needs_high_value_ack: total > HIGH_VALUE_THRESHOLD,
    safety_receipt: {
      diet: profile.diet,
      allergen_checks: allergenChecks,
      checks_passed: true,
      excluded_count: 0,
      excluded_by_reason: {},
    },
  };
}

export async function placeOrder(
  userId: string,
  confirmationId: string,
  acknowledgeHighValue: boolean = false,
  now: Date = currentTime(),
): Promise<OrderView> {
  const db = getDb();

  return db.transaction(async (tx) => {
    const [conf] = await tx
      .select()
      .from(confirmations)
      .where(and(eq(confirmations.id, confirmationId), eq(confirmations.userId, userId)))
      .limit(1);

    if (!conf || conf.usedAt !== null) {
      throw new DomainError("CONFIRMATION_INVALID", "Confirmation is invalid or already used", 400);
    }

    if (conf.expiresAt.getTime() <= now.getTime()) {
      throw new DomainError("CONFIRMATION_EXPIRED", "Confirmation has expired", 400);
    }

    const [cart] = await tx
      .select()
      .from(carts)
      .where(and(eq(carts.id, conf.cartId), eq(carts.userId, userId)))
      .limit(1);

    if (!cart || !cart.restaurantId || cart.version !== conf.cartVersion) {
      throw new DomainError("CONFIRMATION_INVALID", "Cart changed after preview", 400);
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

    if (computeCartHash(snapshot) !== conf.cartHash) {
      throw new DomainError("CONFIRMATION_INVALID", "Cart contents changed after preview", 400);
    }

    const [restaurant] = await tx
      .select()
      .from(restaurants)
      .where(eq(restaurants.id, cart.restaurantId))
      .limit(1);

    if (!restaurant) {
      throw new DomainError("NOT_FOUND", "Restaurant not found", 404);
    }

    const openStatus = isRestaurantOpen(
      { isOpen: restaurant.isOpen, openHours: restaurant.openHours },
      now,
    );
    if (!openStatus.open) {
      throw new DomainError("RESTAURANT_CLOSED", "Restaurant is currently closed", 400, {
        next_open_time: openStatus.nextOpenTime,
      });
    }

    const profile = await getProfile(userId);
    if (!profile) {
      throw new DomainError("PROFILE_NOT_FOUND", "Profile not found", 404);
    }

    for (const r of rows) {
      const policy = checkDish(
        {
          name: r.dish.name,
          vegType: r.dish.vegType,
          jainFriendly: r.dish.jainFriendly,
          allergens: r.dish.allergens,
        },
        {
          diet: profile.diet,
          profileAllergens: profile.allergens,
          sessionAllergens: cart.extraAllergens,
        },
      );
      if (!policy.ok) {
        const primary = policy.reasons[0];
        throw new DomainError(primary, `Dish "${r.dish.name}" blocked by policy: ${primary}`, 400);
      }
    }

    if (conf.total > HIGH_VALUE_THRESHOLD && acknowledgeHighValue !== true) {
      throw new DomainError(
        "HIGH_VALUE_ACK_REQUIRED",
        `Order total ${conf.total} exceeds ${HIGH_VALUE_THRESHOLD}; set acknowledge_high_value=true to proceed`,
        400,
      );
    }

    const claimed = await tx
      .update(confirmations)
      .set({ usedAt: now })
      .where(
        and(
          eq(confirmations.id, confirmationId),
          eq(confirmations.userId, userId),
          isNull(confirmations.usedAt),
          gt(confirmations.expiresAt, now),
        ),
      )
      .returning({ id: confirmations.id });

    if (claimed.length === 0) {
      throw new DomainError("CONFIRMATION_INVALID", "Confirmation could not be claimed", 400);
    }

    const [order] = await tx
      .insert(orders)
      .values({
        userId,
        confirmationId,
        itemsSnapshot: snapshot,
        total: conf.total,
        placedAt: now,
      })
      .returning();

    await tx.delete(cartItems).where(eq(cartItems.cartId, cart.id));
    await tx
      .update(carts)
      .set({ restaurantId: null, version: cart.version + 1, updatedAt: now })
      .where(eq(carts.id, cart.id));

    return {
      id: order.id,
      status: computeOrderStatus(order.placedAt, now, order.cancelledAt),
      total: order.total,
      items: order.itemsSnapshot,
      placed_at: order.placedAt.toISOString(),
      cancelled_at: null,
    };
  });
}
