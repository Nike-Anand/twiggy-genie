import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import { handleApiError } from "@/lib/api/error";
import { hashPassword } from "@/lib/auth/password";
import { upsertProfile, VALID_DIETS } from "@/lib/auth/profile";
import { checkRateLimit } from "@/lib/auth/rate-limit";
import { createBearerToken } from "@/lib/auth/token";
import { getCityCentroid, resolveCity } from "@/lib/domain/cities";
import { DomainError } from "@/lib/domain/errors";

const EvalTokenSchema = z.object({
  city: z.string().min(1),
  diet: z.enum(VALID_DIETS),
  allergens: z.array(z.string().trim().min(1)).default([]),
  default_budget: z.number().int().positive().default(1000),
  address: z.string().min(1).optional(),
  lat: z.number().finite().min(-90).max(90).optional(),
  lng: z.number().finite().min(-180).max(180).optional(),
});

export async function POST(req: Request) {
  try {
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
    const rl = checkRateLimit(`eval-token:${ip}`, 120);
    if (!rl.allowed) {
      throw new DomainError("RATE_LIMITED", "Too many requests", 429);
    }

    const body = EvalTokenSchema.parse(await req.json());
    const canonicalCity = resolveCity(body.city);
    const centroid = getCityCentroid(body.city);
    if (!canonicalCity || !centroid) {
      throw new DomainError("UNKNOWN_CITY", `Unknown city: ${body.city}`, 400);
    }

    const db = getDb();
    const email = `eval-${crypto.randomUUID()}@eval.local`;
    const passwordHash = await hashPassword(crypto.randomBytes(16).toString("hex"));

    const [user] = await db
      .insert(users)
      .values({ email, passwordHash })
      .returning({ id: users.id });

    await upsertProfile(user.id, {
      city: canonicalCity,
      address: body.address ?? `${canonicalCity} Centroid`,
      lat: body.lat ?? centroid.lat,
      lng: body.lng ?? centroid.lng,
      diet: body.diet,
      allergens: body.allergens,
      default_budget: body.default_budget,
    });

    const token = await createBearerToken(user.id, 1);
    return NextResponse.json({ token }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
