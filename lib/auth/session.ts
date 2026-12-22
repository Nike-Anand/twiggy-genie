import { cookies } from "next/headers";
import { createBearerToken, verifyBearerToken } from "./token";

export const SESSION_COOKIE_NAME = "tg_session";

export class UnauthorizedError extends Error {
  readonly status = 401;
  readonly code = "UNAUTHORIZED";
  constructor(message = "Authentication required") {
    super(message);
  }
}

export async function setSessionCookie(userId: string): Promise<string> {
  const token = await createBearerToken(userId, 7);
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 7 * 24 * 60 * 60,
  });
  return token;
}

export async function clearSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE_NAME);
}

export async function getAuthenticatedUserId(req?: Request): Promise<string | null> {
  if (req) {
    const authHeader = req.headers.get("authorization");
    if (authHeader && authHeader.toLowerCase().startsWith("bearer ")) {
      const rawToken = authHeader.slice(7).trim();
      const userId = await verifyBearerToken(rawToken);
      if (userId) return userId;
    }
  }

  try {
    const cookieStore = await cookies();
    const sessionToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    if (sessionToken) {
      return await verifyBearerToken(sessionToken);
    }
  } catch {
    // cookies() may not be available outside Next.js request context (e.g. unit tests)
  }

  return null;
}

export async function requireUserId(req?: Request): Promise<string> {
  const userId = await getAuthenticatedUserId(req);
  if (!userId) {
    throw new UnauthorizedError();
  }
  return userId;
}
