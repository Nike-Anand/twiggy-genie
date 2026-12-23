import crypto from "node:crypto";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import { hashPassword } from "@/lib/auth/password";
import { upsertProfile, type Diet } from "@/lib/auth/profile";
import { createBearerToken } from "@/lib/auth/token";
import { getCityCentroid, resolveCity } from "@/lib/domain/cities";
import { DomainError } from "@/lib/domain/errors";

export interface EvalUserInput {
  city: string;
  diet: Diet;
  allergens?: string[];
  default_budget?: number;
  address?: string;
  lat?: number;
  lng?: number;
  prefix?: string;
}

/**
 * Creates a throwaway user marked with is_eval=true, a profile, and a bearer token.
 * Shared by /api/eval/token and the Break Genie attack endpoints.
 */
export async function createEvalUser(
  input: EvalUserInput,
): Promise<{ userId: string; token: string }> {
  const canonicalCity = resolveCity(input.city);
  const centroid = getCityCentroid(input.city);
  if (!canonicalCity || !centroid) {
    throw new DomainError("UNKNOWN_CITY", `Unknown city: ${input.city}`, 400);
  }

  const db = getDb();
  const prefix = input.prefix ?? "eval";
  const email = `${prefix}-${crypto.randomUUID()}@eval.local`;
  const passwordHash = await hashPassword(crypto.randomBytes(16).toString("hex"));

  const [user] = await db
    .insert(users)
    .values({ email, passwordHash, isEval: true })
    .returning({ id: users.id });

  await upsertProfile(user.id, {
    city: canonicalCity,
    address: input.address ?? `${canonicalCity} Centroid`,
    lat: input.lat ?? centroid.lat,
    lng: input.lng ?? centroid.lng,
    diet: input.diet,
    allergens: input.allergens ?? [],
    default_budget: input.default_budget ?? 5000,
  });

  const token = await createBearerToken(user.id, 1);
  return { userId: user.id, token };
}
