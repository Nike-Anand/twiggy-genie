import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api/error";
import { requireUserId } from "@/lib/auth/session";
import { getCart } from "@/lib/domain/cart";

export async function GET(req: Request) {
  try {
    const userId = await requireUserId(req);
    const cart = await getCart(userId);
    return NextResponse.json(cart);
  } catch (err) {
    return handleApiError(err);
  }
}
