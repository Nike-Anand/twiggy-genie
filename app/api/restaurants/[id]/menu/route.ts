import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { dishes, restaurants } from "@/db/schema";
import { handleApiError } from "@/lib/api/error";
import { getProfile } from "@/lib/auth/profile";
import { requireUserId } from "@/lib/auth/session";
import { DomainError } from "@/lib/domain/errors";
import { checkDish, isRestaurantOpen } from "@/lib/domain/policy";

const MENU_CACHE_TTL_MS = 60_000;
const menuCache = new Map<string, { expiresAt: number; restaurant: typeof restaurants.$inferSelect; dishes: Array<typeof dishes.$inferSelect> }>();

async function loadMenuCatalog(restaurantId: string) {
  const cached = menuCache.get(restaurantId);
  if (cached && cached.expiresAt > Date.now()) return cached;

  const db = getDb();
  const [[restaurant], menuDishes] = await Promise.all([
    db
      .select()
      .from(restaurants)
      .where(eq(restaurants.id, restaurantId))
      .limit(1),
    db.select().from(dishes).where(eq(dishes.restaurantId, restaurantId)),
  ]);
  if (!restaurant) return null;

  const entry = {
    expiresAt: Date.now() + MENU_CACHE_TTL_MS,
    restaurant,
    dishes: menuDishes,
  };
  menuCache.set(restaurantId, entry);
  return entry;
}

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const userId = await requireUserId(req);
    const { id } = await context.params;
    const [catalog, profile] = await Promise.all([
      loadMenuCatalog(id),
      getProfile(userId),
    ]);

    if (!catalog) {
      throw new DomainError("RESTAURANT_NOT_FOUND", "Restaurant not found", 404);
    }
    const { restaurant, dishes: menuDishes } = catalog;

    const openStatus = isRestaurantOpen({
      isOpen: restaurant.isOpen,
      openHours: restaurant.openHours,
    });

    const items = menuDishes.map((d) => {
      const policy = profile
        ? checkDish(
            {
              name: d.name,
              vegType: d.vegType,
              jainFriendly: d.jainFriendly,
              allergens: d.allergens,
            },
            {
              diet: profile.diet,
              profileAllergens: profile.allergens,
            },
          )
        : { ok: true, reasons: [] };

      return {
        dish_id: d.id,
        name: d.name,
        veg_type: d.vegType,
        jain_friendly: d.jainFriendly,
        spice_level: d.spiceLevel,
        allergens: d.allergens,
        price: d.price,
        prep_minutes: d.prepMinutes,
        rating: d.rating,
        eligible: policy.ok,
        policy_reasons: policy.reasons,
      };
    });

    return NextResponse.json({
      restaurant: {
        id: restaurant.id,
        name: restaurant.name,
        city: restaurant.city,
        cuisine: restaurant.cuisine,
        rating: restaurant.rating,
        open_hours: restaurant.openHours,
        is_open: openStatus.open,
        next_open_time: openStatus.nextOpenTime,
        price_band: restaurant.priceBand,
      },
      dishes: items,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
