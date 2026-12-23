import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import { handleApiError } from "@/lib/api/error";
import { requireUserId } from "@/lib/auth/session";
import { DomainError } from "@/lib/domain/errors";

export async function GET(req: Request) {
  try {
    const userId = await requireUserId(req);
    const db = getDb();
    const [user] = await db
      .select({ id: users.id, email: users.email })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    if (!user) {
      throw new DomainError("NOT_FOUND", "User not found", 404);
    }

    return NextResponse.json({ user_id: user.id, email: user.email });
  } catch (err) {
    return handleApiError(err);
  }
}
