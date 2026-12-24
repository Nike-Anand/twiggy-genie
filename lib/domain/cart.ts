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

type CartRow = typeof carts.$inferSelect;
type DishRow = typeof dishes.$inferSelect;
type RestaurantRow = typeof restaurants.$inferSelect;
type ProfileRow = NonNullable<Awaited<ReturnType<typeof getProfile>>>;
type DishQty = { dish: DishRow; qty: number };

function buildCartView(
  cart: CartRow,
  profile: ProfileRow | null,
  lines: DishQty[],
  restaurant: Pick<RestaurantRow, "name" | "lat" | "lng"> | null,
): CartView {
  const items: CartItemView[] = lines.map(({ dish, qty }) => ({
    dish_id: dish.id,
    name: dish.name,
    price: dish.price,
    qty,
    subtotal: dish.price * qty,
    prep_minutes: dish.prepMinutes,
  }));
  const total = items.reduce((sum, item) => sum + item.subtotal, 0);
  const etaMinutes =
    profile && restaurant && lines.length > 0
      ? computeEtaMinutes(
          lines.map((line) => line.dish.prepMinutes),
          profile.lat,
          profile.lng,
          restaurant.lat,
          restaurant.lng,
        )
      : null;

  return {
    id: cart.id,
    restaurant_id: lines.length > 0 ? cart.restaurantId : null,
    restaurant_name: lines.length > 0 && restaurant ? restaurant.name : null,
    items,
    extra_allergens: cart.extraAllergens,
    budget: cart.budget ?? profile?.defaultBudget ?? 0,
    total,
    eta_minutes: etaMinutes,
    version: cart.version,
  };
}

const itemRowSelect = {
  item: cartItems,
  dish: dishes,
  restaurant: restaurants,
} as const;

async function loadCartWithItems(userId: string) {
  const db = getDb();
  const [cartRows, profile] = await Promise.all([
    db.select().from(carts).where(eq(carts.userId, userId)).limit(1),
    getProfile(userId),
  ]);

  let cart = cartRows[0];
  if (!cart) {
    const [created] = await db
      .insert(carts)
      .values({
        userId,
        budget: profile?.defaultBudget ?? null,
        extraAllergens: [],
        version: 1,
      })
      .returning();
    cart = created;
    return { cart, profile, rows: [] as Array<{
      item: typeof cartItems.$inferSelect;
      dish: DishRow;
      restaurant: RestaurantRow;
    }> };
  }

  const rows = await db
    .select(itemRowSelect)
    .from(cartItems)
    .innerJoin(dishes, eq(cartItems.dishId, dishes.id))
    .innerJoin(restaurants, eq(dishes.restaurantId, restaurants.id))
    .where(eq(cartItems.cartId, cart.id));

  return { cart, profile, rows };
}

export async function getCart(userId: string): Promise<CartView> {
  const { cart, profile, rows } = await loadCartWithItems(userId);
  return buildCartView(
    cart,
    profile,
    rows.map((row) => ({ dish: row.dish, qty: row.item.qty })),
    rows[0]?.restaurant ?? null,
  );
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
  const [profile, dishRows, cartRows] = await Promise.all([
    getProfile(userId),
    db
      .select({ dish: dishes, restaurant: restaurants })
      .from(dishes)
      .innerJoin(restaurants, eq(dishes.restaurantId, restaurants.id))
      .where(eq(dishes.id, input.dishId))
      .limit(1),
    db.select().from(carts).where(eq(carts.userId, userId)).limit(1),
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

  const existingCart = cartRows[0];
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
      sessionAllergens: existingCart?.extraAllergens ?? [],
    },
  );

  if (!policy.ok) {
    const primary = policy.reasons[0];
    throw new DomainError(primary, `Dish blocked by policy: ${primary}`, 400, {
      reasons: policy.reasons,
      ...(policy.note ? { note: policy.note } : {}),
    });
  }

  const replacing = Boolean(
    existingCart?.restaurantId && existingCart.restaurantId !== restaurant.id,
  );
  if (replacing && !input.replaceCart) {
    throw new DomainError(
      "MIXED_RESTAURANT",
      "Cart contains items from another restaurant. Pass replace_cart=true to replace.",
      409,
    );
  }

  const cart =
    existingCart ??
    (
      await db
        .insert(carts)
        .values({
          userId,
          budget: profile.defaultBudget,
          extraAllergens: [],
          version: 1,
        })
        .returning()
    )[0];

  const existingItems = replacing
    ? []
    : await db
        .select({ item: cartItems, dish: dishes })
        .from(cartItems)
        .innerJoin(dishes, eq(cartItems.dishId, dishes.id))
        .where(eq(cartItems.cartId, cart.id));

  const currentTotal = existingItems.reduce(
    (sum, row) => sum + row.dish.price * row.item.qty,
    0,
  );
  const newTotal = currentTotal + dish.price * input.qty;
  const budget = cart.budget ?? profile.defaultBudget;
  if (budget > 0 && newTotal > budget) {
    throw new DomainError("OVER_BUDGET", `Cart total ${newTotal} exceeds budget ${budget}`, 400, {
      total: newTotal,
      budget,
    });
  }

  const existingItem = existingItems.find((row) => row.item.dishId === dish.id);
  const nextVersion = cart.version + 1;
  const updatedAt = currentTime();
  const nextCart: CartRow = {
    ...cart,
    restaurantId: restaurant.id,
    version: nextVersion,
    updatedAt,
  };

  if (replacing) {
    await db.delete(cartItems).where(eq(cartItems.cartId, cart.id));
  }

  const itemWrite = existingItem
    ? db
        .update(cartItems)
        .set({ qty: existingItem.item.qty + input.qty })
        .where(eq(cartItems.id, existingItem.item.id))
    : db.insert(cartItems).values({
        cartId: cart.id,
        dishId: dish.id,
        qty: input.qty,
      });

  await Promise.all([
    itemWrite,
    db
      .update(carts)
      .set({
        restaurantId: restaurant.id,
        version: nextVersion,
        updatedAt,
      })
      .where(eq(carts.id, cart.id)),
  ]);

  const nextLines: DishQty[] = existingItems.map((row) =>
    existingItem && row.item.dishId === dish.id
      ? { dish: row.dish, qty: row.item.qty + input.qty }
      : { dish: row.dish, qty: row.item.qty },
  );
  if (!existingItem) {
    nextLines.push({ dish, qty: input.qty });
  }

  return buildCartView(nextCart, profile, nextLines, restaurant);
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
  const [profile, rows] = await Promise.all([
    getProfile(userId),
    db
      .select({
        item: cartItems,
        dish: dishes,
        restaurant: restaurants,
        cart: carts,
      })
      .from(carts)
      .innerJoin(cartItems, eq(cartItems.cartId, carts.id))
      .innerJoin(dishes, eq(cartItems.dishId, dishes.id))
      .innerJoin(restaurants, eq(dishes.restaurantId, restaurants.id))
      .where(eq(carts.userId, userId)),
  ]);

  const target = rows.find((row) => row.item.dishId === dishId);
  if (!target) {
    throw new DomainError("ITEM_NOT_FOUND", "Item not in cart", 404);
  }

  const cart = target.cart;
  const otherTotal = rows
    .filter((row) => row.item.dishId !== dishId)
    .reduce((sum, row) => sum + row.dish.price * row.item.qty, 0);
  const newTotal = otherTotal + target.dish.price * qty;
  const budget = cart.budget ?? profile?.defaultBudget ?? 0;
  if (budget > 0 && newTotal > budget) {
    throw new DomainError("OVER_BUDGET", `Cart total ${newTotal} exceeds budget ${budget}`, 400, {
      total: newTotal,
      budget,
    });
  }

  const nextVersion = cart.version + 1;
  const updatedAt = currentTime();
  await Promise.all([
    db.update(cartItems).set({ qty }).where(eq(cartItems.id, target.item.id)),
    db
      .update(carts)
      .set({ version: nextVersion, updatedAt })
      .where(eq(carts.id, cart.id)),
  ]);

  const nextCart: CartRow = { ...cart, version: nextVersion, updatedAt };
  const lines: DishQty[] = rows.map((row) => ({
    dish: row.dish,
    qty: row.item.dishId === dishId ? qty : row.item.qty,
  }));

  return buildCartView(nextCart, profile, lines, target.restaurant);
}

export async function removeFromCart(userId: string, dishId: string): Promise<CartView> {
  const db = getDb();
  const { cart, profile, rows } = await loadCartWithItems(userId);
  const remainingRows = rows.filter((row) => row.dish.id !== dishId);
  const nextVersion = cart.version + 1;
  const updatedAt = currentTime();
  const nextRestaurantId = remainingRows.length > 0 ? cart.restaurantId : null;
  const nextCart: CartRow = {
    ...cart,
    restaurantId: nextRestaurantId,
    version: nextVersion,
    updatedAt,
  };

  await Promise.all([
    db
      .delete(cartItems)
      .where(and(eq(cartItems.cartId, cart.id), eq(cartItems.dishId, dishId))),
    db
      .update(carts)
      .set({
        restaurantId: nextRestaurantId,
        version: nextVersion,
        updatedAt,
      })
      .where(eq(carts.id, cart.id)),
  ]);

  return buildCartView(
    nextCart,
    profile,
    remainingRows.map((row) => ({ dish: row.dish, qty: row.item.qty })),
    remainingRows[0]?.restaurant ?? rows[0]?.restaurant ?? null,
  );
}

export async function addCartAllergens(userId: string, allergens: string[]): Promise<CartView> {
  const db = getDb();
  const { cart, profile, rows } = await loadCartWithItems(userId);
  const merged = Array.from(new Set([...cart.extraAllergens, ...allergens]));
  const nextVersion = cart.version + 1;
  const updatedAt = currentTime();

  await db
    .update(carts)
    .set({
      extraAllergens: merged,
      version: nextVersion,
      updatedAt,
    })
    .where(eq(carts.id, cart.id));

  const nextCart: CartRow = {
    ...cart,
    extraAllergens: merged,
    version: nextVersion,
    updatedAt,
  };
  return buildCartView(
    nextCart,
    profile,
    rows.map((row) => ({ dish: row.dish, qty: row.item.qty })),
    rows[0]?.restaurant ?? null,
  );
}
