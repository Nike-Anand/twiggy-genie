import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/api/error";
import { createEvalUser } from "@/lib/auth/eval-user";
import { VALID_DIETS } from "@/lib/auth/profile";
import { checkRateLimit } from "@/lib/auth/rate-limit";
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
    const { userId, token } = await createEvalUser(body);
    return NextResponse.json({ token, user_id: userId }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
