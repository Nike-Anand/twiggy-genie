import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { getDb } from "@/db";

export const dynamic = "force-dynamic";

let cachedStatus: { expiresAt: number; body: { ok: boolean; restaurants: number; dishes: number } } | null =
  null;

export async function GET() {
  try {
    if (cachedStatus && cachedStatus.expiresAt > Date.now()) {
      return NextResponse.json(cachedStatus.body);
    }
    const db = getDb();
    const result = await db.execute<{ restaurants: number; dishes: number }>(sql`
      select (select count(*)::int from restaurants) as restaurants,
             (select count(*)::int from dishes) as dishes
    `);
    const row = result.rows[0];
    const body = {
      ok: true,
      restaurants: row?.restaurants ?? 0,
      dishes: row?.dishes ?? 0,
    };
    cachedStatus = { expiresAt: Date.now() + 60_000, body };
    return NextResponse.json(body);
  } catch {
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
