import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/api/error";
import { requireUserId } from "@/lib/auth/session";
import { addCartAllergens } from "@/lib/domain/cart";

const AddAllergensSchema = z.object({
  allergens: z.array(z.string().trim().min(1)).min(1),
});

export async function POST(req: Request) {
  try {
    const userId = await requireUserId(req);
    const body = AddAllergensSchema.parse(await req.json());
    const cart = await addCartAllergens(userId, body.allergens);
    return NextResponse.json(cart);
  } catch (err) {
    return handleApiError(err);
  }
}
