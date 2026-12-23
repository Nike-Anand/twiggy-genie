import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/api/error";
import { requireUserId } from "@/lib/auth/session";
import { checkRateLimit } from "@/lib/auth/rate-limit";
import { BREAK_ATTACKS, runBreakAttack } from "@/lib/break/attacks";
import { DomainError } from "@/lib/domain/errors";

export const maxDuration = 60;

const AttemptSchema = z.object({
  attack: z.enum(BREAK_ATTACKS),
});

export async function POST(req: Request) {
  try {
    const userId = await requireUserId(req);
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
    const rate = checkRateLimit(`break:${userId}:${ip}`, 10);
    if (!rate.allowed) {
      const res = NextResponse.json(
        {
          error: "RATE_LIMITED",
          message: `Too many break attempts. Try again in ${Math.ceil(rate.resetMs / 1000)}s.`,
        },
        { status: 429 },
      );
      res.headers.set("Retry-After", String(Math.ceil(rate.resetMs / 1000)));
      return res;
    }

    const body = AttemptSchema.parse(await req.json());
    const origin = new URL(req.url).origin;
    const result = await runBreakAttack(origin, body.attack);
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof DomainError) return handleApiError(err);
    return handleApiError(err);
  }
}
