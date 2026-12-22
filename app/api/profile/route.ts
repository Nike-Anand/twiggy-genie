import { NextResponse } from "next/server";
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
    const profile = await upsertProfile(userId, body);
    return NextResponse.json(profile);
  } catch (err) {
    return handleApiError(err);
  }
}
