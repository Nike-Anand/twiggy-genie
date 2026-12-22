import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import { handleApiError } from "@/lib/api/error";
import { verifyPassword } from "@/lib/auth/password";
import { setSessionCookie } from "@/lib/auth/session";
import { DomainError } from "@/lib/domain/errors";

const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export async function POST(req: Request) {
  try {
    const body = LoginSchema.parse(await req.json());
    const db = getDb();

    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.email, body.email.toLowerCase()))
      .limit(1);

    if (!user || !(await verifyPassword(body.password, user.passwordHash))) {
      throw new DomainError("INVALID_CREDENTIALS", "Invalid email or password", 401);
    }

    await setSessionCookie(user.id);
    return NextResponse.json({ user_id: user.id, email: user.email });
  } catch (err) {
    return handleApiError(err);
  }
}
