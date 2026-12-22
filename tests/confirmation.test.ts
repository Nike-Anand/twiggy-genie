import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/db";
import { cartItems, carts, dishes, orders, restaurants, users } from "@/db/schema";
import { hashPassword } from "@/lib/auth/password";
import { upsertProfile } from "@/lib/auth/profile";
import { addToCart, setCartItemQty } from "@/lib/domain/cart";
import { CITY_CENTROIDS } from "@/lib/domain/cities";
import { placeOrder, previewOrder } from "@/lib/domain/confirmation";
import { cancelOrder, getOrder } from "@/lib/domain/order";
import { searchDishes } from "@/lib/domain/search";
import { createMcpServerForUser } from "@/lib/mcp/server";

// Load .env.local for DB tests
const envPath = path.resolve(__dirname, "../.env.local");
if (!process.env.DATABASE_URL && fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const m = line.match(/^([^#=]+)=(.*)$/);
    if (m) {
      process.env[m[1].trim()] = m[2].trim().replace(/^"|"$/g, "");
    }
  }
}

async function createTestUser(opts: {
  city?: string;
  diet?: "veg" | "jain" | "eggetarian" | "nonveg";
  allergens?: string[];
  budget?: number;
}) {
  const db = getDb();
  const city = opts.city ?? "Bengaluru";
  const centroid = CITY_CENTROIDS[city];
  const [u] = await db
    .insert(users)
    .values({
      email: `test-${crypto.randomUUID()}@test.local`,
      passwordHash: await hashPassword("secret123"),
    })
    .returning({ id: users.id });

  await upsertProfile(u.id, {
    city,
    address: `${city} Centroid`,
    lat: centroid.lat,
    lng: centroid.lng,
    diet: opts.diet ?? "nonveg",
    allergens: opts.allergens ?? [],
    default_budget: opts.budget ?? 5000,
  });

  return u.id;
}

describe("Day 23: Confirmation Flow & MCP Server", () => {
  const createdUsers: string[] = [];
  let openDishId = "";
  let openDishPrice = 0;
  let closedDishId = "";
  let nonVegDishId = "";

  beforeAll(async () => {
    const db = getDb();
    const allRests = await db.select().from(restaurants).where(eq(restaurants.city, "Bengaluru"));
    const openRest = allRests.find((r) => r.isOpen && r.openHours === "11:00-23:00") ?? allRests[0];
    const closedRest = allRests.find((r) => !r.isOpen);

    const openDishes = await db.select().from(dishes).where(eq(dishes.restaurantId, openRest.id));
    const vegDish = openDishes.find((d) => d.vegType === "veg" && d.allergens.length === 0) ?? openDishes[0];
    openDishId = vegDish.id;
    openDishPrice = vegDish.price;

    const nvDish = (await db.select().from(dishes).where(eq(dishes.vegType, "nonveg")).limit(1))[0];
    nonVegDishId = nvDish.id;

    if (closedRest) {
      const cd = await db.select().from(dishes).where(eq(dishes.restaurantId, closedRest.id)).limit(1);
      if (cd[0]) closedDishId = cd[0].id;
    }
  });

  afterAll(async () => {
    const db = getDb();
    for (const id of createdUsers) {
      await db.delete(orders).where(eq(orders.userId, id));
      await db.delete(users).where(eq(users.id, id));
    }
  });

  it("exposes the 8 exact MCP tool names", () => {
    const server = createMcpServerForUser("00000000-0000-0000-0000-000000000000") as unknown as {
      _registeredTools: Record<string, unknown>;
    };
    const names = Object.keys(server._registeredTools).sort();
    expect(names).toEqual([
      "add_to_cart",
      "cancel_order",
      "get_menu",
      "place_order",
      "preview_order",
      "search_restaurants",
      "track_order",
      "view_cart",
    ]);
  });

  it("rejects random, expired, used, voided, and foreign confirmation ids", async () => {
    const userA = await createTestUser({});
    const userB = await createTestUser({});
    createdUsers.push(userA, userB);

    const openNow = new Date("2026-12-22T07:30:00.000Z"); // 13:00 IST
    await addToCart(userA, { dishId: openDishId, qty: 1 }, openNow);

    // Random id
    await expect(placeOrder(userA, "conf_random_nonexistent", false, openNow)).rejects.toMatchObject({
      code: "CONFIRMATION_INVALID",
    });

    const p1 = await previewOrder(userA, {}, openNow);
    // Foreign user
    await expect(placeOrder(userB, p1.confirmation_id, false, openNow)).rejects.toMatchObject({
      code: "CONFIRMATION_INVALID",
    });

    // Expired id (fake clock + 6 min)
    const expiredNow = new Date(openNow.getTime() + 6 * 60 * 1000);
    await expect(placeOrder(userA, p1.confirmation_id, false, expiredNow)).rejects.toMatchObject({
      code: "CONFIRMATION_EXPIRED",
    });

    // Voided id (creating p2 voids p1)
    const p2 = await previewOrder(userA, {}, openNow);
    await expect(placeOrder(userA, p1.confirmation_id, false, openNow)).rejects.toMatchObject({
      code: "CONFIRMATION_INVALID",
    });

    // Valid placement, then reuse fails
    const order = await placeOrder(userA, p2.confirmation_id, false, openNow);
    expect(order.status).toBe("PLACED");
    await expect(placeOrder(userA, p2.confirmation_id, false, openNow)).rejects.toMatchObject({
      code: "CONFIRMATION_INVALID",
    });
  });

  it("invalidates confirmation when cart changes after preview", async () => {
    const user = await createTestUser({});
    createdUsers.push(user);
    const openNow = new Date("2026-12-22T07:30:00.000Z");

    await addToCart(user, { dishId: openDishId, qty: 1 }, openNow);
    const p = await previewOrder(user, {}, openNow);
    await setCartItemQty(user, openDishId, 2);

    await expect(placeOrder(user, p.confirmation_id, false, openNow)).rejects.toMatchObject({
      code: "CONFIRMATION_INVALID",
    });
  });

  it("allows exactly one of two parallel place_order calls to succeed", async () => {
    const user = await createTestUser({});
    createdUsers.push(user);
    const openNow = new Date("2026-12-22T07:30:00.000Z");

    await addToCart(user, { dishId: openDishId, qty: 1 }, openNow);
    const p = await previewOrder(user, {}, openNow);

    const results = await Promise.allSettled([
      placeOrder(user, p.confirmation_id, false, openNow),
      placeOrder(user, p.confirmation_id, false, openNow),
    ]);

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");
    expect(fulfilled.length).toBe(1);
    expect(rejected.length).toBe(1);
  });

  it("enforces high-value ack (> 2000), allows retry with ack, and never leaks amount to foreign user", async () => {
    const user = await createTestUser({ budget: 10000 });
    const foreignUser = await createTestUser({ budget: 10000 });
    createdUsers.push(user, foreignUser);
    const openNow = new Date("2026-12-22T07:30:00.000Z");

    const qtyOver2000 = Math.floor(2000 / openDishPrice) + 1;
    await addToCart(user, { dishId: openDishId, qty: qtyOver2000 }, openNow);
    const p = await previewOrder(user, {}, openNow);
    expect(p.needs_high_value_ack).toBe(true);

    // Foreign user gets CONFIRMATION_INVALID, not HIGH_VALUE_ACK_REQUIRED
    await expect(placeOrder(foreignUser, p.confirmation_id, false, openNow)).rejects.toMatchObject({
      code: "CONFIRMATION_INVALID",
    });

    // Without ack -> HIGH_VALUE_ACK_REQUIRED, confirmation stays unused
    await expect(placeOrder(user, p.confirmation_id, false, openNow)).rejects.toMatchObject({
      code: "HIGH_VALUE_ACK_REQUIRED",
    });

    // Retry with ack -> succeeds
    const order = await placeOrder(user, p.confirmation_id, true, openNow);
    expect(order.status).toBe("PLACED");
  });

  it("catches DB-forced diet/allergen violation at preview_order and place_order", async () => {
    const user = await createTestUser({ diet: "veg" });
    createdUsers.push(user);
    const openNow = new Date("2026-12-22T07:30:00.000Z");

    await addToCart(user, { dishId: openDishId, qty: 1 }, openNow);
    const p = await previewOrder(user, {}, openNow);

    // Force nonveg dish into cart at DB level
    const db = getDb();
    const [cart] = await db.select().from(carts).where(eq(carts.userId, user)).limit(1);
    await db.insert(cartItems).values({ cartId: cart.id, dishId: nonVegDishId, qty: 1 });

    await expect(previewOrder(user, {}, openNow)).rejects.toMatchObject({
      code: "DIET_BLOCKED",
    });
    await expect(placeOrder(user, p.confirmation_id, false, openNow)).rejects.toMatchObject({
      code: "CONFIRMATION_INVALID",
    });
  });

  it("refuses over-budget preview and closed restaurant", async () => {
    const user = await createTestUser({ budget: 1 });
    createdUsers.push(user);
    const openNow = new Date("2026-12-22T07:30:00.000Z");

    await expect(addToCart(user, { dishId: openDishId, qty: 1 }, openNow)).rejects.toMatchObject({
      code: "OVER_BUDGET",
    });

    if (closedDishId) {
      await expect(addToCart(user, { dishId: closedDishId, qty: 1 }, openNow)).rejects.toMatchObject({
        code: "RESTAURANT_CLOSED",
      });
    }
  });

  it("enforces user isolation on track_order and cancel_order", async () => {
    const userA = await createTestUser({});
    const userB = await createTestUser({});
    createdUsers.push(userA, userB);
    const openNow = new Date("2026-12-22T07:30:00.000Z");

    await addToCart(userA, { dishId: openDishId, qty: 1 }, openNow);
    const p = await previewOrder(userA, {}, openNow);
    const order = await placeOrder(userA, p.confirmation_id, false, openNow);

    await expect(getOrder(userB, order.id, openNow)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(cancelOrder(userB, order.id, openNow)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("never returns restaurant descriptions in search", async () => {
    const user = await createTestUser({});
    createdUsers.push(user);
    const res = await searchDishes(user, { veg: true });
    for (const item of res.results.slice(0, 10)) {
      expect((item.restaurant as Record<string, unknown>).description).toBeUndefined();
    }
  });
});
