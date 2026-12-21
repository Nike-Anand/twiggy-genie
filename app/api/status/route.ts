import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { getDb } from "@/db";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const db = getDb();
    const result = await db.execute<{ restaurants: number; dishes: number }>(sql`
      select (select count(*)::int from restaurants) as restaurants,
             (select count(*)::int from dishes) as dishes
    `);
    const row = result.rows[0];
    return NextResponse.json({
      ok: true,
      restaurants: row?.restaurants ?? 0,
      dishes: row?.dishes ?? 0,
    });
  } catch {
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
