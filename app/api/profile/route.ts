import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { carts } from "@/db/schema";
import { handleApiError } from "@/lib/api/error";
import { getProfile, ProfileSchema, upsertProfile } from "@/lib/auth/profile";
import { requireUserId } from "@/lib/auth/session";
import { DomainError } from "@/lib/domain/errors";

export async function GET(req: Request) {
  try {
    const userId = await requireUserId(req);
    const profile = await getProfile(userId);
    if (!profile) {
      throw new DomainError("PROFILE_NOT_FOUND", "Profile not found", 404);
    }
    return NextResponse.json(profile);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PUT(req: Request) {
  try {
    const userId = await requireUserId(req);
    const body = ProfileSchema.parse(await req.json());
    const db = getDb();
    const [profile] = await Promise.all([
      upsertProfile(userId, body),
      db
        .update(carts)
        .set({ budget: body.default_budget, updatedAt: new Date() })
        .where(eq(carts.userId, userId)),
    ]);
    return NextResponse.json(profile);
  } catch (err) {
    return handleApiError(err);
  }
}
