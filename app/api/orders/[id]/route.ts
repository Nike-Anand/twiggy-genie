import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api/error";
import { requireUserId } from "@/lib/auth/session";
import { getOrder } from "@/lib/domain/order";

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const userId = await requireUserId(req);
    const { id } = await context.params;
    const order = await getOrder(userId, id);
    return NextResponse.json(order);
  } catch (err) {
    return handleApiError(err);
  }
}
