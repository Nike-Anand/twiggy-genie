import { sql } from "drizzle-orm";
import { getDb } from "@/db";

export const dynamic = "force-dynamic";

type CityRow = {
  city: string;
  restaurant_count: number;
  open_count: number;
  dish_count: number;
};

type SampleRow = {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  rating: number;
  open_hours: string;
  is_open: boolean;
  dish_count: number;
};

export default async function Home() {
  const db = getDb();

  const cityResult = await db.execute<CityRow>(sql`
    select r.city,
           count(distinct r.id)::int as restaurant_count,
           count(distinct r.id) filter (where r.is_open)::int as open_count,
           count(d.id)::int as dish_count
    from restaurants r
    left join dishes d on d.restaurant_id = r.id
    group by r.city
    order by r.city
  `);
  const cities = cityResult.rows;

  const sampleResult = await db.execute<SampleRow>(sql`
    select r.id, r.name, r.city, r.cuisine, r.rating, r.open_hours, r.is_open,
           count(d.id)::int as dish_count
    from restaurants r
    left join dishes d on d.restaurant_id = r.id
    group by r.id
    order by r.id
    limit 6
  `);
  const samples = sampleResult.rows;

  const totalRestaurants = cities.reduce((sum, row) => sum + row.restaurant_count, 0);
  const totalOpen = cities.reduce((sum, row) => sum + row.open_count, 0);
  const totalDishes = cities.reduce((sum, row) => sum + row.dish_count, 0);

  return (
    <main>
      <h1>Twiggy Genie</h1>
      <p className="subtitle">Seeded catalogue from the Twiggy dataset.</p>

      <section className="cards">
        <div className="card">
          <div className="label">Restaurants</div>
          <div className="value">{totalRestaurants}</div>
        </div>
        <div className="card">
          <div className="label">Open now</div>
          <div className="value">{totalOpen}</div>
        </div>
        <div className="card">
          <div className="label">Dishes</div>
          <div className="value">{totalDishes}</div>
        </div>
        <div className="card">
          <div className="label">Cities</div>
          <div className="value">{cities.length}</div>
        </div>
      </section>

      <h2 className="section-title">By city</h2>
      <table>
        <thead>
          <tr>
            <th>City</th>
            <th>Restaurants</th>
            <th>Open</th>
            <th>Dishes</th>
          </tr>
        </thead>
        <tbody>
          {cities.map((row) => (
            <tr key={row.city}>
              <td>{row.city}</td>
              <td>{row.restaurant_count}</td>
              <td>{row.open_count}</td>
              <td>{row.dish_count}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2 className="section-title">Sample restaurants</h2>
      <table>
        <thead>
          <tr>
            <th>Id</th>
            <th>Name</th>
            <th>City</th>
            <th>Cuisine</th>
            <th>Rating</th>
            <th>Hours (IST)</th>
            <th>Open flag</th>
            <th>Dishes</th>
          </tr>
        </thead>
        <tbody>
          {samples.map((row) => (
            <tr key={row.id}>
              <td>{row.id}</td>
              <td>{row.name}</td>
              <td>{row.city}</td>
              <td>{row.cuisine}</td>
              <td>{row.rating}</td>
              <td>{row.open_hours}</td>
              <td>{row.is_open ? "Yes" : "No"}</td>
              <td>{row.dish_count}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <p className="note">Descriptions are never shown or returned by tools.</p>
    </main>
  );
}
