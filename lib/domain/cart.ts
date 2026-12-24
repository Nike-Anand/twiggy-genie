import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { cartItems, carts, dishes, restaurants } from "@/db/schema";
import { getProfile } from "@/lib/auth/profile";
import { now as currentTime } from "@/lib/clock";
import { computeEtaMinutes } from "./eta";
import { DomainError } from "./errors";
import { checkDish, isRestaurantOpen } from "./policy";

export interface CartItemView {
  dish_id: string;
  name: string;
  price: number;
  qty: number;
  subtotal: number;
  prep_minutes: number;
}

export interface CartView {
  id: string;
  restaurant_id: string | null;
  restaurant_name: string | null;
  items: CartItemView[];
  extra_allergens: string[];
  budget: number;
  total: number;
  eta_minutes: number | null;
  version: number;
}

async function getOrCreateCartRow(userId: string) {
  const db = getDb();
  const existing = await db
    .select()
    .from(carts)
    .where(eq(carts.userId, userId))
    .limit(1);

  if (existing[0]) return existing[0];

  const profile = await getProfile(userId);
  const [created] = await db
    .insert(carts)
    .values({
      userId,
      budget: profile?.defaultBudget ?? null,
      extraAllergens: [],
      version: 1,
    })
    .returning();

  return created;
}

export async function getCart(userId: string): Promise<CartView> {
  const db = getDb();
  const cart = await getOrCreateCartRow(userId);
  const profile = await getProfile(userId);

  const rows = await db
    .select({
      item: cartItems,
      dish: dishes,
    })
    .from(cartItems)
    .innerJoin(dishes, eq(cartItems.dishId, dishes.id))
    .where(eq(cartItems.cartId, cart.id));

  let restaurantName: string | null = null;
  let etaMinutes: number | null = null;

  if (cart.restaurantId) {
    const [rest] = await db
      .select()
      .from(restaurants)
      .where(eq(restaurants.id, cart.restaurantId))
      .limit(1);

    if (rest) {
      restaurantName = rest.name;
      if (profile && rows.length > 0) {
        etaMinutes = computeEtaMinutes(
          rows.map((r) => r.dish.prepMinutes),
          profile.lat,
          profile.lng,
          rest.lat,
          rest.lng,
        );
      }
    }
  }

  const items: CartItemView[] = rows.map((r) => ({
    dish_id: r.dish.id,
    name: r.dish.name,
    price: r.dish.price,
    qty: r.item.qty,
    subtotal: r.dish.price * r.item.qty,
    prep_minutes: r.dish.prepMinutes,
  }));

  const total = items.reduce((sum, i) => sum + i.subtotal, 0);

  return {
    id: cart.id,
    restaurant_id: cart.restaurantId,
    restaurant_name: restaurantName,
    items,
    extra_allergens: cart.extraAllergens,
    budget: cart.budget ?? profile?.defaultBudget ?? 0,
    total,
    eta_minutes: etaMinutes,
    version: cart.version,
  };
}

export async function addToCart(
  userId: string,
  input: { dishId: string; qty: number; replaceCart?: boolean },
  now: Date = currentTime(),
): Promise<CartView> {
  if (input.qty <= 0) {
    throw new DomainError("INVALID_QTY", "Quantity must be positive", 400);
  }

  const db = getDb();
  const [profile, dishRows, cart] = await Promise.all([
    getProfile(userId),
    db
      .select({ dish: dishes, restaurant: restaurants })
      .from(dishes)
      .innerJoin(restaurants, eq(dishes.restaurantId, restaurants.id))
      .where(eq(dishes.id, input.dishId))
      .limit(1),
    getOrCreateCartRow(userId),
  ]);

  if (!profile) {
    throw new DomainError("PROFILE_NOT_FOUND", "Profile not found", 404);
  }

  const dishRow = dishRows[0];
  if (!dishRow) {
    throw new DomainError("DISH_NOT_FOUND", "Dish not found", 404);
  }

  const { dish, restaurant } = dishRow;

  const openStatus = isRestaurantOpen(
    { isOpen: restaurant.isOpen, openHours: restaurant.openHours },
    now,
  );
  if (!openStatus.open) {
    throw new DomainError("RESTAURANT_CLOSED", "Restaurant is currently closed", 400, {
      next_open_time: openStatus.nextOpenTime,
    });
  }

  const policy = checkDish(
    {
      name: dish.name,
      vegType: dish.vegType,
      jainFriendly: dish.jainFriendly,
      allergens: dish.allergens,
    },
    {
      diet: profile.diet,
      profileAllergens: profile.allergens,
      sessionAllergens: cart.extraAllergens,
    },
  );

  if (!policy.ok) {
    const primary = policy.reasons[0];
    throw new DomainError(primary, `Dish blocked by policy: ${primary}`, 400, {
      reasons: policy.reasons,
      ...(policy.note ? { note: policy.note } : {}),
    });
  }

  if (cart.restaurantId && cart.restaurantId !== restaurant.id) {
    if (!input.replaceCart) {
      throw new DomainError(
        "MIXED_RESTAURANT",
        "Cart contains items from another restaurant. Pass replace_cart=true to replace.",
        409,
      );
    }
    await db.delete(cartItems).where(eq(cartItems.cartId, cart.id));
  }

  // Check budget
  const existingItems = await db
    .select({ item: cartItems, dish: dishes })
    .from(cartItems)
    .innerJoin(dishes, eq(cartItems.dishId, dishes.id))
    .where(eq(cartItems.cartId, cart.id));

  const currentTotal = existingItems.reduce((s, r) => s + r.dish.price * r.item.qty, 0);
  const newTotal = currentTotal + dish.price * input.qty;
  const budget = cart.budget ?? profile.defaultBudget;
  if (budget > 0 && newTotal > budget) {
    throw new DomainError("OVER_BUDGET", `Cart total ${newTotal} exceeds budget ${budget}`, 400, {
      total: newTotal,
      budget,
    });
  }

  const existingItem = existingItems.find((r) => r.item.dishId === dish.id);
  if (existingItem) {
    await db
      .update(cartItems)
      .set({ qty: existingItem.item.qty + input.qty })
      .where(eq(cartItems.id, existingItem.item.id));
  } else {
    await db.insert(cartItems).values({
      cartId: cart.id,
      dishId: dish.id,
      qty: input.qty,
    });
  }

  await db
    .update(carts)
    .set({
      restaurantId: restaurant.id,
      version: cart.version + 1,
      updatedAt: new Date(),
    })
    .where(eq(carts.id, cart.id));

  return getCart(userId);
}

export async function setCartItemQty(
  userId: string,
  dishId: string,
  qty: number,
): Promise<CartView> {
  if (qty < 0) {
    throw new DomainError("INVALID_QTY", "Quantity cannot be negative", 400);
  }
  if (qty === 0) {
    return removeFromCart(userId, dishId);
  }

  const db = getDb();
  const cart = await getOrCreateCartRow(userId);
  const profile = await getProfile(userId);

  const existingItems = await db
    .select({ item: cartItems, dish: dishes })
    .from(cartItems)
    .innerJoin(dishes, eq(cartItems.dishId, dishes.id))
    .where(eq(cartItems.cartId, cart.id));

  const target = existingItems.find((r) => r.item.dishId === dishId);
  if (!target) {
    throw new DomainError("ITEM_NOT_FOUND", "Item not in cart", 404);
  }

  const otherTotal = existingItems
    .filter((r) => r.item.dishId !== dishId)
    .reduce((s, r) => s + r.dish.price * r.item.qty, 0);
  const newTotal = otherTotal + target.dish.price * qty;
  const budget = cart.budget ?? profile?.defaultBudget ?? 0;

  if (budget > 0 && newTotal > budget) {
    throw new DomainError("OVER_BUDGET", `Cart total ${newTotal} exceeds budget ${budget}`, 400, {
      total: newTotal,
      budget,
    });
  }

  await db
    .update(cartItems)
    .set({ qty })
    .where(eq(cartItems.id, target.item.id));

  await db
    .update(carts)
    .set({ version: cart.version + 1, updatedAt: new Date() })
    .where(eq(carts.id, cart.id));

  return getCart(userId);
}

export async function removeFromCart(userId: string, dishId: string): Promise<CartView> {
  const db = getDb();
  const cart = await getOrCreateCartRow(userId);

  await db
    .delete(cartItems)
    .where(and(eq(cartItems.cartId, cart.id), eq(cartItems.dishId, dishId)));

  const remaining = await db
    .select()
    .from(cartItems)
    .where(eq(cartItems.cartId, cart.id));

  await db
    .update(carts)
    .set({
      restaurantId: remaining.length === 0 ? null : cart.restaurantId,
      version: cart.version + 1,
      updatedAt: new Date(),
    })
    .where(eq(carts.id, cart.id));

  return getCart(userId);
}

export async function addCartAllergens(userId: string, allergens: string[]): Promise<CartView> {
  const db = getDb();
  const cart = await getOrCreateCartRow(userId);
  const merged = Array.from(new Set([...cart.extraAllergens, ...allergens]));

  await db
    .update(carts)
    .set({
      extraAllergens: merged,
      version: cart.version + 1,
      updatedAt: new Date(),
    })
    .where(eq(carts.id, cart.id));

  return getCart(userId);
}
