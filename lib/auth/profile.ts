import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { profiles } from "@/db/schema";
import { resolveCity } from "@/lib/domain/cities";

export const VALID_DIETS = ["veg", "jain", "eggetarian", "nonveg"] as const;
export type Diet = (typeof VALID_DIETS)[number];

export const ProfileSchema = z.object({
  city: z.string().min(1).refine((c) => resolveCity(c) !== null, {
    message: "Unknown city",
  }),
  address: z.string().min(1),
  lat: z.number().finite().min(-90).max(90),
  lng: z.number().finite().min(-180).max(180),
  diet: z.enum(VALID_DIETS),
  allergens: z.array(z.string().trim().min(1)),
  default_budget: z.number().int().positive(),
});

export type ProfileInput = z.infer<typeof ProfileSchema>;

export interface UserProfile {
  userId: string;
  city: string;
  address: string;
  lat: number;
  lng: number;
  diet: Diet;
  allergens: string[];
  defaultBudget: number;
}

export async function getProfile(userId: string): Promise<UserProfile | null> {
  const db = getDb();
  const rows = await db
    .select()
    .from(profiles)
    .where(eq(profiles.userId, userId))
    .limit(1);

  const row = rows[0];
  if (!row) return null;

  return {
    userId: row.userId,
    city: row.city,
    address: row.address,
    lat: row.lat,
    lng: row.lng,
    diet: row.diet as Diet,
    allergens: row.allergens,
    defaultBudget: row.defaultBudget,
  };
}

export async function upsertProfile(userId: string, input: ProfileInput): Promise<UserProfile> {
  const db = getDb();
  const canonicalCity = resolveCity(input.city) ?? input.city;

  const [row] = await db
    .insert(profiles)
    .values({
      userId,
      city: canonicalCity,
      address: input.address,
      lat: input.lat,
      lng: input.lng,
      diet: input.diet,
      allergens: input.allergens,
      defaultBudget: input.default_budget,
    })
    .onConflictDoUpdate({
      target: profiles.userId,
      set: {
        city: canonicalCity,
        address: input.address,
        lat: input.lat,
        lng: input.lng,
        diet: input.diet,
        allergens: input.allergens,
        defaultBudget: input.default_budget,
      },
    })
    .returning();

  return {
    userId: row.userId,
    city: row.city,
    address: row.address,
    lat: row.lat,
    lng: row.lng,
    diet: row.diet as Diet,
    allergens: row.allergens,
    defaultBudget: row.defaultBudget,
  };
}
