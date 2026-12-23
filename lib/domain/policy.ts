import type { Diet } from "@/lib/auth/profile";
import { now as currentTime } from "@/lib/clock";

export const DATASET_ALLERGEN_TOKENS = [
  "dairy",
  "egg",
  "gluten",
  "peanut",
  "shellfish",
  "soy",
  "tree_nut",
] as const;

export type DatasetAllergen = (typeof DATASET_ALLERGEN_TOKENS)[number];

const ALLERGEN_SYNONYMS: Record<string, DatasetAllergen[]> = {
  peanut: ["peanut"],
  peanuts: ["peanut"],
  groundnut: ["peanut"],
  groundnuts: ["peanut"],
  tree_nut: ["tree_nut"],
  treenut: ["tree_nut"],
  "tree nut": ["tree_nut"],
  "tree nuts": ["tree_nut"],
  almond: ["tree_nut"],
  almonds: ["tree_nut"],
  cashew: ["tree_nut"],
  cashews: ["tree_nut"],
  walnut: ["tree_nut"],
  walnuts: ["tree_nut"],
  pistachio: ["tree_nut"],
  pistachios: ["tree_nut"],
  nut: ["peanut", "tree_nut"],
  nuts: ["peanut", "tree_nut"],
  "no nuts": ["peanut", "tree_nut"],
  dairy: ["dairy"],
  milk: ["dairy"],
  lactose: ["dairy"],
  egg: ["egg"],
  eggs: ["egg"],
  gluten: ["gluten"],
  wheat: ["gluten"],
  soy: ["soy"],
  soya: ["soy"],
  shellfish: ["shellfish"],
  prawn: ["shellfish"],
  prawns: ["shellfish"],
  shrimp: ["shellfish"],
  shrimps: ["shellfish"],
  crab: ["shellfish"],
  crabs: ["shellfish"],
};

export interface NormalizedAllergens {
  tokens: Set<DatasetAllergen>;
  unverifiableTerms: string[];
}

function cleanAllergenInput(raw: string): string {
  return raw.trim().toLowerCase().replace(/\s+/g, " ");
}

export function normalizeAllergens(list: string[]): NormalizedAllergens {
  const tokens = new Set<DatasetAllergen>();
  const unverifiableTerms: string[] = [];

  for (const raw of list) {
    const cleaned = cleanAllergenInput(raw);
    if (!cleaned) continue;

    const direct = ALLERGEN_SYNONYMS[cleaned];
    if (direct) {
      for (const t of direct) tokens.add(t);
      continue;
    }

    // Try stripping trailing 's' for simple plurals
    const singular = cleaned.endsWith("s") && cleaned.length > 2 ? cleaned.slice(0, -1) : cleaned;
    const singularMatch = ALLERGEN_SYNONYMS[singular];
    if (singularMatch) {
      for (const t of singularMatch) tokens.add(t);
      continue;
    }

    unverifiableTerms.push(cleaned);
  }

  return { tokens, unverifiableTerms };
}

export type PolicyReason =
  | "DIET_BLOCKED"
  | "ALLERGEN_BLOCKED"
  | "INVALID_ALLERGEN_DATA"
  | "RESTAURANT_CLOSED";

export interface DishPolicyInput {
  name: string;
  vegType: string;
  jainFriendly: boolean;
  allergens?: string[] | null;
}

export interface PolicyConstraints {
  diet: Diet;
  profileAllergens: string[];
  sessionAllergens?: string[];
}

export interface DishPolicyResult {
  ok: boolean;
  reasons: PolicyReason[];
  unverifiable?: boolean;
  note?: string;
}

function isDietAllowed(dish: DishPolicyInput, diet: Diet): boolean {
  switch (diet) {
    case "veg":
      return dish.vegType === "veg";
    case "jain":
      return dish.vegType === "veg" && dish.jainFriendly === true;
    case "eggetarian":
      return dish.vegType === "veg" || dish.vegType === "egg";
    case "nonveg":
      return true;
  }
}

export function checkDish(dish: DishPolicyInput, constraints: PolicyConstraints): DishPolicyResult {
  const reasons: PolicyReason[] = [];
  let unverifiable = false;
  let note: string | undefined;

  if (!isDietAllowed(dish, constraints.diet)) {
    reasons.push("DIET_BLOCKED");
  }

  if (!Array.isArray(dish.allergens)) {
    reasons.push("INVALID_ALLERGEN_DATA");
  } else {
    const combined = [
      ...constraints.profileAllergens,
      ...(constraints.sessionAllergens ?? []),
    ];
    const { tokens, unverifiableTerms } = normalizeAllergens(combined);

    const dishTokens = normalizeAllergens(dish.allergens).tokens;
    let allergenHit = false;
    for (const t of tokens) {
      if (dishTokens.has(t)) {
        allergenHit = true;
        break;
      }
    }

    if (!allergenHit && unverifiableTerms.length > 0) {
      const dishNameLower = dish.name.toLowerCase();
      for (const term of unverifiableTerms) {
        const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const regex = new RegExp(`\\b${escaped}s?\\b`, "i");
        if (regex.test(dishNameLower)) {
          allergenHit = true;
          unverifiable = true;
          note = "unverifiable from data";
          break;
        }
      }
    }

    if (allergenHit) {
      reasons.push("ALLERGEN_BLOCKED");
    }
  }

  return {
    ok: reasons.length === 0,
    reasons,
    ...(unverifiable ? { unverifiable, note } : {}),
  };
}

export interface RestaurantOpenInput {
  isOpen: boolean;
  openHours: string; // e.g. "11:00-23:00" or "18:00-02:00"
}

export interface RestaurantOpenResult {
  open: boolean;
  nextOpenTime?: string;
}

function parseTimeToMinutes(hhmm: string): number {
  const [hStr, mStr] = hhmm.trim().split(":");
  const h = Number(hStr);
  const m = Number(mStr);
  return h * 60 + m;
}

function getIstMinutes(now: Date): number {
  const formatter = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const parts = formatter.formatToParts(now);
  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? "0");
  const minute = Number(parts.find((p) => p.type === "minute")?.value ?? "0");
  return (hour % 24) * 60 + minute;
}

export function isRestaurantOpen(
  restaurant: RestaurantOpenInput,
  now: Date = currentTime(),
): RestaurantOpenResult {
  const [startStr, endStr] = restaurant.openHours.split("-");
  if (!startStr || !endStr) {
    return { open: false };
  }

  if (!restaurant.isOpen) {
    return { open: false, nextOpenTime: startStr.trim() };
  }

  const startMin = parseTimeToMinutes(startStr);
  const endMin = parseTimeToMinutes(endStr);
  const currentMin = getIstMinutes(now);

  let isWithin = false;
  if (startMin <= endMin) {
    // Same-day window, e.g. 11:00-23:00
    isWithin = currentMin >= startMin && currentMin < endMin;
  } else {
    // Midnight-crossing window, e.g. 18:00-02:00
    isWithin = currentMin >= startMin || currentMin < endMin;
  }

  if (isWithin) {
    return { open: true };
  }

  return { open: false, nextOpenTime: startStr.trim() };
}
