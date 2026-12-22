import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api/error";
import { requireUserId } from "@/lib/auth/session";
import { cancelOrder } from "@/lib/domain/order";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const userId = await requireUserId(req);
    const { id } = await context.params;
    const order = await cancelOrder(userId, id);
    return NextResponse.json(order);
  } catch (err) {
    return handleApiError(err);
  }
}
