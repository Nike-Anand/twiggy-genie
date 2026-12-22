import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import { handleApiError } from "@/lib/api/error";
import { hashPassword } from "@/lib/auth/password";
import { ProfileSchema, upsertProfile } from "@/lib/auth/profile";
import { setSessionCookie } from "@/lib/auth/session";
import { DomainError } from "@/lib/domain/errors";

const SignupSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
  profile: ProfileSchema.optional(),
});

export async function POST(req: Request) {
  try {
    const body = SignupSchema.parse(await req.json());
    const db = getDb();

    const existing = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, body.email.toLowerCase()))
      .limit(1);

    if (existing[0]) {
      throw new DomainError("EMAIL_EXISTS", "Email already registered", 409);
    }

    const passwordHash = await hashPassword(body.password);
    const [user] = await db
      .insert(users)
      .values({ email: body.email.toLowerCase(), passwordHash })
      .returning({ id: users.id, email: users.email });

    if (body.profile) {
      await upsertProfile(user.id, body.profile);
    }

    await setSessionCookie(user.id);
    return NextResponse.json({ user_id: user.id, email: user.email }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
