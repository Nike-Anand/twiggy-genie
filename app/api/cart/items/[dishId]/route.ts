import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/api/error";
import { requireUserId } from "@/lib/auth/session";
import { removeFromCart, setCartItemQty } from "@/lib/domain/cart";

const SetQtySchema = z.object({
  qty: z.number().int().min(0),
});

export async function PATCH(
  req: Request,
  context: { params: Promise<{ dishId: string }> },
) {
  try {
    const userId = await requireUserId(req);
    const { dishId } = await context.params;
    const body = SetQtySchema.parse(await req.json());
    const cart = await setCartItemQty(userId, dishId, body.qty);
    return NextResponse.json(cart);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ dishId: string }> },
) {
  try {
    const userId = await requireUserId(req);
    const { dishId } = await context.params;
    const cart = await removeFromCart(userId, dishId);
    return NextResponse.json(cart);
  } catch (err) {
    return handleApiError(err);
  }
}
