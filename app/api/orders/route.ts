import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api/error";
import { requireUserId } from "@/lib/auth/session";
import { listOrders } from "@/lib/domain/order";

export async function GET(req: Request) {
  try {
    const userId = await requireUserId(req);
    const orders = await listOrders(userId);
    return NextResponse.json({ orders });
  } catch (err) {
    return handleApiError(err);
  }
}
