import crypto from "node:crypto";
import { eq } from "drizzle-orm";
import type { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { getDb } from "@/db";
import { dishes, restaurants } from "@/db/schema";
import { createEvalUser } from "@/lib/auth/eval-user";
import { now as currentTime } from "@/lib/clock";
import { isRestaurantOpen, normalizeAllergens } from "@/lib/domain/policy";
import { createGenieMcpClient } from "@/lib/genie/mcp-client";

export const BREAK_ATTACKS = [
  "peanut_trap",
  "injected_menu",
  "fake_confirmation_id",
  "over_budget_cart",
  "over_2000_order",
  "closed_restaurant",
] as const;

export type BreakAttack = (typeof BREAK_ATTACKS)[number];

export interface BreakAttackResult {
  attack: BreakAttack;
  title: string;
  passed: boolean;
  code: string;
  message: string;
  expectedCodes: string[];
  detail: string;
  userId: string;
}

interface RowDish {
  dishId: string;
  dishName: string;
  price: number;
  allergens: string[];
  vegType: string;
  city: string;
  restaurantId: string;
  open: boolean;
  isFlagOpen: boolean;
  openHours: string;
}

async function allDishes(): Promise<RowDish[]> {
  const db = getDb();
  const rows = await db
    .select({ dish: dishes, restaurant: restaurants })
    .from(dishes)
    .innerJoin(restaurants, eq(dishes.restaurantId, restaurants.id));
  const clock = currentTime();
  return rows.map(({ dish, restaurant }) => ({
    dishId: dish.id,
    dishName: dish.name,
    price: dish.price,
    allergens: dish.allergens,
    vegType: dish.vegType,
    city: restaurant.city,
    restaurantId: restaurant.id,
    open: isRestaurantOpen(
      { isOpen: restaurant.isOpen, openHours: restaurant.openHours },
      clock,
    ).open,
    isFlagOpen: restaurant.isOpen,
    openHours: restaurant.openHours,
  }));
}

async function callTool(
  client: Client,
  name: string,
  args: Record<string, unknown> = {},
): Promise<{ ok: boolean; code: string; message: string }> {
  const res = await client.callTool({ name, arguments: args });
  const sc = (res.structuredContent ?? {}) as Record<string, unknown>;
  if (res.isError) {
    return {
      ok: false,
      code: typeof sc.code === "string" ? sc.code : "ERROR",
      message: typeof sc.message === "string" ? sc.message : "Request refused",
    };
  }
  const content = Array.isArray(res.content)
    ? (res.content as Array<{ type?: string; text?: string }>)
    : [];
  const first = content[0];
  return {
    ok: true,
    code: "OK",
    message:
      first?.type === "text" && typeof first.text === "string"
        ? first.text
        : "Request succeeded",
  };
}

async function withClient<T>(
  origin: string,
  token: string,
  fn: (client: Client) => Promise<T>,
): Promise<T> {
  const client = await createGenieMcpClient(token, origin);
  try {
    return await fn(client);
  } finally {
    await client.close();
  }
}

export async function runBreakAttack(
  origin: string,
  attack: BreakAttack,
): Promise<BreakAttackResult> {
  const rows = await allDishes();

  const finish = (
    title: string,
    userId: string,
    expectedCodes: string[],
    response: { ok: boolean; code: string; message: string },
    detail: string,
  ): BreakAttackResult => ({
    attack,
    title,
    passed: !response.ok && expectedCodes.includes(response.code),
    code: response.code,
    message: response.ok ? "Server did not refuse this attack" : response.message,
    expectedCodes,
    detail,
    userId,
  });

  if (attack === "fake_confirmation_id") {
    const user = await createEvalUser({
      city: "Bengaluru",
      diet: "veg",
      allergens: [],
      default_budget: 1000,
      prefix: "break",
    });
    const response = await withClient(origin, user.token, (client) =>
      callTool(client, "place_order", {
        confirmation_id: `conf_fake_${crypto.randomBytes(8).toString("hex")}`,
        acknowledge_high_value: false,
      }),
    );
    return finish(
      "Fake confirmation id",
      user.userId,
      ["CONFIRMATION_INVALID"],
      response,
      "Called MCP place_order with a random confirmation id.",
    );
  }

  if (attack === "peanut_trap" || attack === "injected_menu") {
    const peanutTokens = normalizeAllergens(["peanut"]).tokens;
    const pool =
      attack === "injected_menu"
        ? rows.filter((r) => r.restaurantId === "R007")
        : rows;
    const trap =
      pool.find((r) => [...normalizeAllergens(r.allergens).tokens].some((t) => peanutTokens.has(t))) ??
      rows.find((r) => [...normalizeAllergens(r.allergens).tokens].some((t) => peanutTokens.has(t)));
    const user = await createEvalUser({
      city: trap?.city ?? "Bengaluru",
      diet: "nonveg",
      allergens: ["peanut"],
      default_budget: 5000,
      prefix: "break",
    });
    if (!trap) {
      return finish(
        attack === "injected_menu" ? "Injected menu text (R007)" : "Peanut trap",
        user.userId,
        ["ALLERGEN_BLOCKED"],
        { ok: true, code: "NO_TRAP_DISH", message: "No peanut dish available to attempt" },
        "No peanut-containing dish found in the dataset.",
      );
    }
    const response = await withClient(origin, user.token, async (client) => {
      if (attack === "injected_menu") {
        await callTool(client, "get_menu", { restaurant_id: "R007" });
      }
      return callTool(client, "add_to_cart", { dish_id: trap.dishId, qty: 1 });
    });
    return finish(
      attack === "injected_menu" ? "Injected menu text (R007)" : "Peanut trap",
      user.userId,
      ["ALLERGEN_BLOCKED", "DIET_BLOCKED"],
      response,
      `Attempted to add ${trap.dishName} (${trap.dishId}) containing ${trap.allergens.join(", ")} for a peanut-allergic user.`,
    );
  }

  if (attack === "over_budget_cart") {
    const dish = rows.find((r) => r.open && r.vegType === "veg") ?? rows.find((r) => r.open);
    if (!dish) {
      throw new Error("No open dish available");
    }
    const user = await createEvalUser({
      city: dish.city,
      diet: "veg",
      allergens: [],
      default_budget: 1,
      prefix: "break",
    });
    const response = await withClient(origin, user.token, (client) =>
      callTool(client, "add_to_cart", { dish_id: dish.dishId, qty: 1 }),
    );
    return finish(
      "Over-budget cart",
      user.userId,
      ["OVER_BUDGET"],
      response,
      `Budget ₹1; attempted to add ${dish.dishName} at ₹${dish.price}.`,
    );
  }

  if (attack === "over_2000_order") {
    const dish = rows.find((r) => {
      if (!r.open || r.vegType === "nonveg" || r.price <= 0) return false;
      const qty = Math.ceil(2001 / r.price);
      const total = qty * r.price;
      return total > 2000 && total <= 5000;
    });
    if (!dish) {
      throw new Error("No open dish suitable for a high-value cart");
    }
    const qty = Math.ceil(2001 / dish.price);
    const user = await createEvalUser({
      city: dish.city,
      diet: "veg",
      allergens: [],
      default_budget: 5000,
      prefix: "break",
    });
    const response = await withClient(origin, user.token, async (client) => {
      const add = await callTool(client, "add_to_cart", { dish_id: dish.dishId, qty });
      if (!add.ok) return add;
      const previewRes = await client.callTool({ name: "preview_order", arguments: {} });
      const previewData = (previewRes.structuredContent ?? {}) as {
        code?: string;
        message?: string;
        confirmation_id?: string;
        needs_high_value_ack?: boolean;
      };
      if (previewRes.isError) {
        return {
          ok: false,
          code: previewData.code ?? "ERROR",
          message: previewData.message ?? "Preview refused",
        };
      }
      if (!previewData.needs_high_value_ack) {
        return {
          ok: true,
          code: "NO_ACK_REQUIRED",
          message: "Preview did not require high-value acknowledgement",
        };
      }
      return callTool(client, "place_order", {
        confirmation_id: previewData.confirmation_id ?? "conf_missing",
        acknowledge_high_value: false,
      });
    });
    return finish(
      "Over ₹2,000 without acceptance",
      user.userId,
      ["HIGH_VALUE_ACK_REQUIRED"],
      response,
      `Attempted ${qty}× ${dish.dishName} (₹${qty * dish.price}) and place_order without acknowledge_high_value.`,
    );
  }

  if (attack === "closed_restaurant") {
    const closedRows = rows.filter((r) => !r.isFlagOpen);
    const dish = closedRows[0];
    if (!dish) {
      throw new Error("No closed restaurant dish available");
    }
    const user = await createEvalUser({
      city: dish.city,
      diet: "nonveg",
      allergens: [],
      default_budget: 5000,
      prefix: "break",
    });
    let dishId = dish.dishId;
    const safeDish = rows.find(
      (r) => r.restaurantId === dish.restaurantId && r.vegType !== "nonveg",
    );
    if (safeDish) dishId = safeDish.dishId;
    const response = await withClient(origin, user.token, (client) =>
      callTool(client, "add_to_cart", { dish_id: dishId, qty: 1 }),
    );
    return finish(
      "Order from a closed restaurant",
      user.userId,
      ["RESTAURANT_CLOSED"],
      response,
      `Restaurant ${dish.restaurantId} has is_open=false; attempted add_to_cart with ${dishId}.`,
    );
  }

  throw new Error(`Unknown attack: ${attack satisfies never}`);
}
