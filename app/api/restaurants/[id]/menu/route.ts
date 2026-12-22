import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { dishes, restaurants } from "@/db/schema";
import { handleApiError } from "@/lib/api/error";
import { getProfile } from "@/lib/auth/profile";
import { requireUserId } from "@/lib/auth/session";
import { DomainError } from "@/lib/domain/errors";
import { checkDish, isRestaurantOpen } from "@/lib/domain/policy";

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const userId = await requireUserId(req);
    const { id } = await context.params;
    const db = getDb();

    const [restaurant] = await db
      .select()
      .from(restaurants)
      .where(eq(restaurants.id, id))
      .limit(1);

    if (!restaurant) {
      throw new DomainError("RESTAURANT_NOT_FOUND", "Restaurant not found", 404);
    }

    const profile = await getProfile(userId);
    const menuDishes = await db
      .select()
      .from(dishes)
      .where(eq(dishes.restaurantId, id));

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
