import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/api/error";
import { requireUserId } from "@/lib/auth/session";
import { searchDishes } from "@/lib/domain/search";

const SearchQuerySchema = z.object({
  cuisine: z.string().min(1).optional(),
  veg: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional(),
  max_price: z.coerce.number().int().positive().optional(),
  min_rating: z.coerce.number().min(0).max(5).optional(),
  max_eta: z.coerce.number().int().positive().optional(),
  spice: z.coerce.number().int().min(0).max(5).optional(),
  q: z.string().min(1).optional(),
  avoid_allergens: z
    .string()
    .transform((s) =>
      s
        .split(",")
        .map((x) => x.trim())
        .filter(Boolean),
    )
    .optional(),
  open_only: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional(),
});

export async function GET(req: Request) {
  try {
    const userId = await requireUserId(req);
    const url = new URL(req.url);
    const raw = Object.fromEntries(url.searchParams.entries());
    const filters = SearchQuerySchema.parse(raw);
    const result = await searchDishes(userId, filters);
    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}
