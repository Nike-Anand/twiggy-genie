import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/api/error";
import { requireUserId } from "@/lib/auth/session";
import { addToCart } from "@/lib/domain/cart";

const AddItemSchema = z.object({
  dish_id: z.string().min(1),
  qty: z.number().int().positive(),
  replace_cart: z.boolean().optional(),
});

export async function POST(req: Request) {
  try {
    const userId = await requireUserId(req);
    const body = AddItemSchema.parse(await req.json());
    const cart = await addToCart(userId, {
      dishId: body.dish_id,
      qty: body.qty,
      replaceCart: body.replace_cart,
    });
    return NextResponse.json(cart);
  } catch (err) {
    return handleApiError(err);
  }
}
