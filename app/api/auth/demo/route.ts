import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import { handleApiError } from "@/lib/api/error";
import { hashPassword } from "@/lib/auth/password";
import { upsertProfile } from "@/lib/auth/profile";
import { setSessionCookie } from "@/lib/auth/session";
import { CITY_CENTROIDS } from "@/lib/domain/cities";

const DEMO_EMAIL = "demo@twiggy.local";

export async function POST() {
  try {
    const db = getDb();
    let [user] = await db
      .select({ id: users.id, email: users.email })
      .from(users)
      .where(eq(users.email, DEMO_EMAIL))
      .limit(1);

    if (!user) {
      const passwordHash = await hashPassword("demo1234");
      [user] = await db
        .insert(users)
        .values({ email: DEMO_EMAIL, passwordHash })
        .returning({ id: users.id, email: users.email });
    }

    const centroid = CITY_CENTROIDS.Bengaluru;
    await upsertProfile(user.id, {
      city: "Bengaluru",
      address: "Bengaluru Center",
      lat: centroid.lat,
      lng: centroid.lng,
      diet: "veg",
      allergens: ["peanut"],
      default_budget: 1000,
    });

    await setSessionCookie(user.id);
    return NextResponse.json({ user_id: user.id, email: user.email });
  } catch (err) {
    return handleApiError(err);
  }
}
