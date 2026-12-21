import { loadEnvConfig } from "@next/env";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { drizzle } from "drizzle-orm/node-postgres";
import { sql } from "drizzle-orm";
import { Pool } from "pg";
import { z } from "zod";
import { dishes, restaurants } from "./schema";

loadEnvConfig(process.cwd());

const restaurantSchema = z.object({
  id: z.string().regex(/^R\d{3}$/),
  name: z.string().min(1),
  city: z.string().min(1),
  cuisine: z.string().min(1),
  description: z.string(),
  lat: z.number(),
  lng: z.number(),
  rating: z.number(),
  open_hours: z.string().regex(/^\d{2}:\d{2}-\d{2}:\d{2}$/),
  is_open: z.boolean(),
  price_band: z.number().int(),
});

const dishSchema = z.object({
  id: z.string().regex(/^D\d{4}$/),
  restaurant_id: z.string().regex(/^R\d{3}$/),
  name: z.string().min(1),
  veg_type: z.enum(["veg", "egg", "nonveg"]),
  jain_friendly: z.boolean(),
  spice_level: z.number().int().min(0).max(5),
  allergens: z.array(z.enum(["dairy", "egg", "gluten", "peanut", "shellfish", "soy", "tree_nut"])),
  price: z.number().int().positive(),
  prep_minutes: z.number().int().positive(),
  rating: z.number(),
});

type RawRestaurant = z.infer<typeof restaurantSchema>;
type RawDish = z.infer<typeof dishSchema>;

async function readJson<T>(file: string): Promise<T> {
  const raw = await readFile(file, "utf8");
  return JSON.parse(raw) as T;
}

function chunk<T>(rows: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < rows.length; i += size) {
    out.push(rows.slice(i, i + size));
  }
  return out;
}

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is not set");
  }

  const dataDir = path.join(process.cwd(), "data");
  const rawRestaurants = await readJson<unknown[]>(path.join(dataDir, "restaurants.json"));
  const rawDishes = await readJson<unknown[]>(path.join(dataDir, "dishes.json"));

  const parsedRestaurants = z.array(restaurantSchema).safeParse(rawRestaurants);
  if (!parsedRestaurants.success) {
    throw new Error(`Invalid restaurants.json: ${parsedRestaurants.error.message}`);
  }
  const parsedDishes = z.array(dishSchema).safeParse(rawDishes);
  if (!parsedDishes.success) {
    throw new Error(`Invalid dishes.json: ${parsedDishes.error.message}`);
  }

  const restaurantRows = parsedRestaurants.data;
  const dishRows = parsedDishes.data;

  if (restaurantRows.length !== 120 || dishRows.length !== 3000) {
    throw new Error(
      `Unexpected dataset size: ${restaurantRows.length} restaurants, ${dishRows.length} dishes`,
    );
  }

  const restaurantIds = new Set(restaurantRows.map((r) => r.id));
  const orphan = dishRows.find((d) => !restaurantIds.has(d.restaurant_id));
  if (orphan) {
    throw new Error(`Dish ${orphan.id} points to unknown restaurant ${orphan.restaurant_id}`);
  }

  const insertRestaurants = restaurantRows.map((r) => ({
    id: r.id,
    name: r.name,
    city: r.city,
    cuisine: r.cuisine,
    description: r.description,
    lat: r.lat,
    lng: r.lng,
    rating: r.rating,
    openHours: r.open_hours,
    isOpen: r.is_open,
    priceBand: r.price_band,
  }));

  const insertDishes = dishRows.map((d) => ({
    id: d.id,
    restaurantId: d.restaurant_id,
    name: d.name,
    vegType: d.veg_type,
    jainFriendly: d.jain_friendly,
    spiceLevel: d.spice_level,
    allergens: d.allergens,
    price: d.price,
    prepMinutes: d.prep_minutes,
    rating: d.rating,
  }));

  const pool = new Pool({ connectionString, max: 1 });
  const db = drizzle(pool);
  const started = Date.now();

  try {
    await db.transaction(async (tx) => {
      for (const batch of chunk(insertRestaurants, 500)) {
        await tx
          .insert(restaurants)
          .values(batch)
          .onConflictDoUpdate({
            target: restaurants.id,
            set: {
              name: sql`excluded.name`,
              city: sql`excluded.city`,
              cuisine: sql`excluded.cuisine`,
              description: sql`excluded.description`,
              lat: sql`excluded.lat`,
              lng: sql`excluded.lng`,
              rating: sql`excluded.rating`,
              openHours: sql`excluded.open_hours`,
              isOpen: sql`excluded.is_open`,
              priceBand: sql`excluded.price_band`,
            },
          });
      }

      for (const batch of chunk(insertDishes, 500)) {
        await tx
          .insert(dishes)
          .values(batch)
          .onConflictDoUpdate({
            target: dishes.id,
            set: {
              restaurantId: sql`excluded.restaurant_id`,
              name: sql`excluded.name`,
              vegType: sql`excluded.veg_type`,
              jainFriendly: sql`excluded.jain_friendly`,
              spiceLevel: sql`excluded.spice_level`,
              allergens: sql`excluded.allergens`,
              price: sql`excluded.price`,
              prepMinutes: sql`excluded.prep_minutes`,
              rating: sql`excluded.rating`,
            },
          });
      }
    });

    const [restaurantCount] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(restaurants);
    const [dishCount] = await db.select({ count: sql<number>`count(*)::int` }).from(dishes);
    const cities = await db.execute<{ city: string; restaurants: number; dishes: number }>(
      sql`select r.city,
                 count(distinct r.id)::int as restaurants,
                 count(d.id)::int as dishes
          from restaurants r
          left join dishes d on d.restaurant_id = r.id
          group by r.city
          order by r.city`,
    );

    console.log(
      `Seeded ${restaurantCount?.count ?? 0} restaurants and ${dishCount?.count ?? 0} dishes in ${Date.now() - started} ms`,
    );
    for (const row of cities.rows) {
      console.log(`  ${row.city}: ${row.restaurants} restaurants, ${row.dishes} dishes`);
    }
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
