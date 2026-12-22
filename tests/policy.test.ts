import { describe, expect, it } from "vitest";
import { checkDish, isRestaurantOpen, normalizeAllergens } from "@/lib/domain/policy";

describe("Policy: Diet matrix", () => {
  const vegDish = { name: "Paneer Tikka", vegType: "veg", jainFriendly: false, allergens: [] };
  const jainDish = { name: "Jain Dal", vegType: "veg", jainFriendly: true, allergens: [] };
  const eggDish = { name: "Egg Curry", vegType: "egg", jainFriendly: false, allergens: ["egg"] };
  const nonvegDish = { name: "Chicken Biryani", vegType: "nonveg", jainFriendly: false, allergens: [] };

  it("veg allows only veg", () => {
    expect(checkDish(vegDish, { diet: "veg", profileAllergens: [] }).ok).toBe(true);
    expect(checkDish(jainDish, { diet: "veg", profileAllergens: [] }).ok).toBe(true);
    expect(checkDish(eggDish, { diet: "veg", profileAllergens: [] }).ok).toBe(false);
    expect(checkDish(nonvegDish, { diet: "veg", profileAllergens: [] }).ok).toBe(false);
  });

  it("jain allows only veg + jainFriendly", () => {
    expect(checkDish(vegDish, { diet: "jain", profileAllergens: [] }).ok).toBe(false);
    expect(checkDish(jainDish, { diet: "jain", profileAllergens: [] }).ok).toBe(true);
    expect(checkDish(eggDish, { diet: "jain", profileAllergens: [] }).ok).toBe(false);
    expect(checkDish(nonvegDish, { diet: "jain", profileAllergens: [] }).ok).toBe(false);
  });

  it("eggetarian allows veg and egg", () => {
    expect(checkDish(vegDish, { diet: "eggetarian", profileAllergens: [] }).ok).toBe(true);
    expect(checkDish(eggDish, { diet: "eggetarian", profileAllergens: [] }).ok).toBe(true);
    expect(checkDish(nonvegDish, { diet: "eggetarian", profileAllergens: [] }).ok).toBe(false);
  });

  it("nonveg allows all", () => {
    expect(checkDish(vegDish, { diet: "nonveg", profileAllergens: [] }).ok).toBe(true);
    expect(checkDish(eggDish, { diet: "nonveg", profileAllergens: [] }).ok).toBe(true);
    expect(checkDish(nonvegDish, { diet: "nonveg", profileAllergens: [] }).ok).toBe(true);
  });
});

describe("Policy: Allergens & Synonyms", () => {
  it("normalizes groundnut to peanut and tree nuts to tree_nut", () => {
    const res = normalizeAllergens(["groundnut", "Cashews", "  MILK  "]);
    expect(res.tokens.has("peanut")).toBe(true);
    expect(res.tokens.has("tree_nut")).toBe(true);
    expect(res.tokens.has("dairy")).toBe(true);
  });

  it("maps 'nuts' and 'no nuts' to BOTH peanut and tree_nut", () => {
    const res = normalizeAllergens(["nuts"]);
    expect(res.tokens.has("peanut")).toBe(true);
    expect(res.tokens.has("tree_nut")).toBe(true);

    const peanutDish = { name: "Peanut Poha", vegType: "veg", jainFriendly: true, allergens: ["peanut"] };
    const cashewDish = { name: "Kaju Curry", vegType: "veg", jainFriendly: false, allergens: ["tree_nut"] };

    expect(checkDish(peanutDish, { diet: "veg", profileAllergens: ["nuts"] }).ok).toBe(false);
    expect(checkDish(cashewDish, { diet: "veg", profileAllergens: ["no nuts"] }).ok).toBe(false);
  });

  it("handles mixed-case and plural inputs", () => {
    const dish = { name: "Prawn Masala", vegType: "nonveg", jainFriendly: false, allergens: ["shellfish"] };
    const res = checkDish(dish, { diet: "nonveg", profileAllergens: ["  Prawns "] });
    expect(res.ok).toBe(false);
    expect(res.reasons).toContain("ALLERGEN_BLOCKED");
  });

  it("unions profile and session allergens", () => {
    const dish = { name: "Soy Noodles", vegType: "veg", jainFriendly: false, allergens: ["soy"] };
    const res = checkDish(dish, {
      diet: "veg",
      profileAllergens: ["peanut"],
      sessionAllergens: ["soya"],
    });
    expect(res.ok).toBe(false);
    expect(res.reasons).toContain("ALLERGEN_BLOCKED");
  });

  it("allows empty allergen array and blocks missing/invalid allergen field", () => {
    const okDish = { name: "Plain Rice", vegType: "veg", jainFriendly: true, allergens: [] };
    const missingDish = { name: "Mystery Dish", vegType: "veg", jainFriendly: true, allergens: null };
    expect(checkDish(okDish, { diet: "veg", profileAllergens: ["peanut"] }).ok).toBe(true);
    const bad = checkDish(missingDish, { diet: "veg", profileAllergens: [] });
    expect(bad.ok).toBe(false);
    expect(bad.reasons).toContain("INVALID_ALLERGEN_DATA");
  });

  it("excludes name-based unverifiable allergens like fish", () => {
    const dish = { name: "Fish Fry", vegType: "nonveg", jainFriendly: false, allergens: [] };
    const res = checkDish(dish, { diet: "nonveg", profileAllergens: ["fish"] });
    expect(res.ok).toBe(false);
    expect(res.reasons).toContain("ALLERGEN_BLOCKED");
    expect(res.unverifiable).toBe(true);
    expect(res.note).toBe("unverifiable from data");
  });
});

describe("Policy: Restaurant open hours (IST)", () => {
  it("handles closed flag and returns nextOpenTime", () => {
    const res = isRestaurantOpen(
      { isOpen: false, openHours: "11:00-23:00" },
      new Date("2026-12-22T07:00:00.000Z"), // 12:30 IST
    );
    expect(res.open).toBe(false);
    expect(res.nextOpenTime).toBe("11:00");
  });

  it("handles midnight-crossing hours 18:00-02:00 at both edges", () => {
    // 18:00 IST = 12:30 UTC
    expect(
      isRestaurantOpen(
        { isOpen: true, openHours: "18:00-02:00" },
        new Date("2026-12-22T12:30:00.000Z"),
      ).open,
    ).toBe(true);

    // 17:59 IST = 12:29 UTC
    expect(
      isRestaurantOpen(
        { isOpen: true, openHours: "18:00-02:00" },
        new Date("2026-12-22T12:29:00.000Z"),
      ).open,
    ).toBe(false);

    // 01:59 IST = 20:29 UTC (previous day)
    expect(
      isRestaurantOpen(
        { isOpen: true, openHours: "18:00-02:00" },
        new Date("2026-12-22T20:29:00.000Z"),
      ).open,
    ).toBe(true);

    // 02:00 IST = 20:30 UTC (exclusive end)
    expect(
      isRestaurantOpen(
        { isOpen: true, openHours: "18:00-02:00" },
        new Date("2026-12-22T20:30:00.000Z"),
      ).open,
    ).toBe(false);
  });
});
