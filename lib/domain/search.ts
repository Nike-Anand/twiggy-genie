import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { dishes, restaurants } from "@/db/schema";
import { getProfile } from "@/lib/auth/profile";
import { now as currentTime } from "@/lib/clock";
import { computeEtaMinutes } from "./eta";
import { checkDish, isRestaurantOpen } from "./policy";

export interface SearchFilters {
  cuisine?: string;
  veg?: boolean;
  max_price?: number;
  min_rating?: number;
  max_eta?: number;
  spice?: number;
  q?: string;
  avoid_allergens?: string[];
  open_only?: boolean;
}

export interface SearchDishItem {
  dish_id: string;
  name: string;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
  eta_minutes: number;
  restaurant: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
    rating: number;
    open_hours: string;
    is_open: boolean;
    price_band: number;
  };
}

export interface SearchResult {
  results: SearchDishItem[];
  excluded_counts: Record<string, number>;
  near_misses: SearchDishItem[];
  relaxed_constraint: string | null;
}

const CITY_CATALOG_TTL_MS = 60_000;
const cityCatalogCache = new Map<
  string,
  {
    expiresAt: number;
    rows: Array<{ dish: typeof dishes.$inferSelect; restaurant: typeof restaurants.$inferSelect }>;
  }
>();

async function loadCityCatalog(city: string) {
  const cached = cityCatalogCache.get(city);
  if (cached && cached.expiresAt > Date.now()) return cached.rows;

  const db = getDb();
  const rows = await db
    .select({
      dish: dishes,
      restaurant: restaurants,
    })
    .from(dishes)
    .innerJoin(restaurants, eq(dishes.restaurantId, restaurants.id))
    .where(eq(restaurants.city, city));

  cityCatalogCache.set(city, {
    expiresAt: Date.now() + CITY_CATALOG_TTL_MS,
    rows,
  });
  return rows;
}

export async function searchDishes(
  userId: string,
  filters: SearchFilters,
  now: Date = currentTime(),
): Promise<SearchResult> {
  const profile = await getProfile(userId);
  if (!profile) {
    throw new Error("Profile not found");
  }

  const rows = await loadCityCatalog(profile.city);

  const excluded_counts: Record<string, number> = {};
  const bumpExcluded = (reason: string) => {
    excluded_counts[reason] = (excluded_counts[reason] ?? 0) + 1;
  };

  const policyEligible: SearchDishItem[] = [];

  for (const { dish, restaurant } of rows) {
    const openStatus = isRestaurantOpen(
      { isOpen: restaurant.isOpen, openHours: restaurant.openHours },
      now,
    );
    if (filters.open_only && !openStatus.open) {
      bumpExcluded("RESTAURANT_CLOSED");
      continue;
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
        sessionAllergens: filters.avoid_allergens,
      },
    );

    if (!policy.ok) {
      for (const reason of policy.reasons) {
        bumpExcluded(reason);
      }
      continue;
    }

    const etaMinutes = computeEtaMinutes(
      [dish.prepMinutes],
      profile.lat,
      profile.lng,
      restaurant.lat,
      restaurant.lng,
    );

    policyEligible.push({
      dish_id: dish.id,
      name: dish.name,
      veg_type: dish.vegType,
      jain_friendly: dish.jainFriendly,
      spice_level: dish.spiceLevel,
      allergens: dish.allergens,
      price: dish.price,
      prep_minutes: dish.prepMinutes,
      rating: dish.rating,
      eta_minutes: etaMinutes,
      restaurant: {
        id: restaurant.id,
        name: restaurant.name,
        city: restaurant.city,
        cuisine: restaurant.cuisine,
        rating: restaurant.rating,
        open_hours: restaurant.openHours,
        is_open: openStatus.open,
        price_band: restaurant.priceBand,
      },
    });
  }

  const matchesFilters = (item: SearchDishItem, f: SearchFilters): boolean => {
    if (f.cuisine && item.restaurant.cuisine.toLowerCase() !== f.cuisine.toLowerCase()) {
      return false;
    }
    if (f.veg && item.veg_type !== "veg") {
      return false;
    }
    if (f.max_price !== undefined && item.price > f.max_price) {
      return false;
    }
    if (f.min_rating !== undefined && item.rating < f.min_rating) {
      return false;
    }
    if (f.max_eta !== undefined && item.eta_minutes > f.max_eta) {
      return false;
    }
    if (f.spice !== undefined && item.spice_level > f.spice) {
      return false;
    }
    if (f.q) {
      const q = f.q.toLowerCase();
      if (
        !item.name.toLowerCase().includes(q) &&
        !item.restaurant.name.toLowerCase().includes(q) &&
        !item.restaurant.cuisine.toLowerCase().includes(q)
      ) {
        return false;
      }
    }
    return true;
  };

  const results = policyEligible.filter((item) => matchesFilters(item, filters));
  if (results.length > 0) {
    return {
      results,
      excluded_counts,
      near_misses: [],
      relaxed_constraint: null,
    };
  }

  // Near-miss relaxation: only max_price, max_eta, min_rating may relax (never diet or allergens)
  const relaxOrder: Array<{ key: "max_price" | "max_eta" | "min_rating"; label: string }> = [
    { key: "max_price", label: "max_price" },
    { key: "max_eta", label: "max_eta" },
    { key: "min_rating", label: "min_rating" },
  ];

  for (const { key, label } of relaxOrder) {
    if (filters[key] !== undefined) {
      const relaxed = { ...filters, [key]: undefined };
      const nearMisses = policyEligible.filter((item) => matchesFilters(item, relaxed));
      if (nearMisses.length > 0) {
        return {
          results: [],
          excluded_counts,
          near_misses: nearMisses.slice(0, 10),
          relaxed_constraint: label,
        };
      }
    }
  }

  return {
    results: [],
    excluded_counts,
    near_misses: [],
    relaxed_constraint: null,
  };
}
