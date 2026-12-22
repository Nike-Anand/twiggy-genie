import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import { hashPassword } from "@/lib/auth/password";
import { classifyYes, extractSessionAllergens } from "@/lib/genie/classifier";
import { buildGenieModelTools } from "@/lib/genie/mcp-client";
import {
  clearPendingCheckout,
  getOrCreateGenieSession,
  setPendingCheckout,
} from "@/lib/genie/session-store";

const envPath = path.resolve(__dirname, "../.env.local");
if (!process.env.DATABASE_URL && fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const m = line.match(/^([^#=]+)=(.*)$/);
    if (m) {
      process.env[m[1].trim()] = m[2].trim().replace(/^"|"$/g, "");
    }
  }
}

describe("Day 24: classifyYes & extractSessionAllergens", () => {
  it("accepts clear yes and Hinglish variants", () => {
    expect(classifyYes("yes")).toBe(true);
    expect(classifyYes("  Confirm! ")).toBe(true);
    expect(classifyYes("place it")).toBe(true);
    expect(classifyYes("haan")).toBe(true);
    expect(classifyYes("ok go ahead")).toBe(true);
  });

  it("rejects mixed, negative, and question messages", () => {
    expect(classifyYes("no")).toBe(false);
    expect(classifyYes("not yet")).toBe(false);
    expect(classifyYes("yes but make it two")).toBe(false);
    expect(classifyYes("yes, remove the dessert")).toBe(false);
    expect(classifyYes("yes?")).toBe(false);
  });

  it("extracts session allergens", () => {
    expect(extractSessionAllergens("no peanuts please")).toContain("peanuts");
    expect(extractSessionAllergens("keep it nut-free")).toContain("nuts");
    expect(extractSessionAllergens("I'm allergic to dairy")).toContain("dairy");
  });
});

describe("Day 24: Approval Gate & Multi-Instance Session Store", () => {
  const createdUsers: string[] = [];

  afterAll(async () => {
    const db = getDb();
    for (const id of createdUsers) {
      await db.delete(users).where(eq(users.id, id));
    }
  });

  it("never exposes place_order to the model tools", () => {
    const tools = buildGenieModelTools({} as never, {
      sessionAllergens: [],
      traces: [],
      onPreview: async () => {},
      onCartMutated: async () => {},
    });
    expect(Object.keys(tools)).not.toContain("place_order");
    expect(Object.keys(tools)).toContain("checkout");
  });

  it("persists pending_checkout in DB across separate requests and blocks foreign users", async () => {
    const db = getDb();
    const [u1] = await db
      .insert(users)
      .values({ email: `g1-${crypto.randomUUID()}@test.local`, passwordHash: await hashPassword("x") })
      .returning({ id: users.id });
    const [u2] = await db
      .insert(users)
      .values({ email: `g2-${crypto.randomUUID()}@test.local`, passwordHash: await hashPassword("x") })
      .returning({ id: users.id });
    createdUsers.push(u1.id, u2.id);

    // Instance 1 creates session & sets pending_checkout
    const s1 = await getOrCreateGenieSession(u1.id);
    await setPendingCheckout(u1.id, s1.id, {
      confirmation_id: "conf_test_123",
      cart_version: 2,
      total: 343,
      needs_high_value_ack: false,
      expires_at: new Date(Date.now() + 300_000).toISOString(),
      preview: {} as never,
    });

    // Instance 2 reads it from DB
    const s2 = await getOrCreateGenieSession(u1.id, s1.id);
    expect(s2.pendingCheckout?.confirmation_id).toBe("conf_test_123");

    // Foreign user cannot access s1.id
    await expect(getOrCreateGenieSession(u2.id, s1.id)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });

    // Clearing removes it
    await clearPendingCheckout(u1.id, s1.id);
    const s3 = await getOrCreateGenieSession(u1.id, s1.id);
    expect(s3.pendingCheckout).toBeNull();
  });
});
