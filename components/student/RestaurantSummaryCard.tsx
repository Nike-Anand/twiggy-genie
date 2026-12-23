import { Clock3, MapPin, Star, Utensils } from 'lucide-react'
import type { MenuRestaurant } from '@/types/api'

export function RestaurantSummaryCard({
  restaurant,
  dishCount,
}: Readonly<{ restaurant: MenuRestaurant; dishCount: number }>) {
  return (
    <section className="rounded-2xl border border-swiggy-border bg-white p-4 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="truncate text-xl font-extrabold text-swiggy-ink">
            {restaurant.name}
          </h1>
          <p className="mt-1 text-sm font-medium text-swiggy-muted">
            {restaurant.cuisine} · {restaurant.city}
          </p>
        </div>
        <span
          className={`shrink-0 rounded-full px-2.5 py-1.5 text-xs font-bold ${
            restaurant.is_open
              ? 'bg-swiggy-orange-soft text-swiggy-orange'
              : 'bg-swiggy-canvas text-swiggy-muted'
          }`}
        >
          {restaurant.is_open ? 'Open now' : 'Closed'}
        </span>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-swiggy-canvas px-3 py-1.5 text-xs font-semibold text-swiggy-ink">
          <Star aria-hidden="true" className="size-3.5 fill-[#1BA672] text-[#1BA672]" />
          {restaurant.rating.toFixed(1)}
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-swiggy-canvas px-3 py-1.5 text-xs font-semibold text-swiggy-ink">
          <Utensils aria-hidden="true" className="size-3.5" />
          {dishCount} {dishCount === 1 ? 'dish' : 'dishes'}
        </span>
        <span className="rounded-full bg-swiggy-canvas px-3 py-1.5 text-xs font-semibold text-swiggy-ink">
          Price band {'₹'.repeat(restaurant.price_band)}
        </span>
      </div>

      <p className="mt-3 flex items-center gap-2 text-sm font-medium text-swiggy-muted">
        <Clock3 aria-hidden="true" className="size-4 shrink-0 text-swiggy-orange" />
        <span className="truncate">Open hours (IST) · {restaurant.open_hours}</span>
      </p>
      <p className="mt-1 flex items-center gap-2 text-sm font-medium text-swiggy-muted">
        {restaurant.is_open ? (
          <MapPin aria-hidden="true" className="size-4 shrink-0 text-swiggy-orange" />
        ) : (
          <Clock3 aria-hidden="true" className="size-4 shrink-0 text-swiggy-orange" />
        )}
        <span className="truncate">
          {restaurant.is_open
            ? `Open now · ${restaurant.city}`
            : `Closed · Opens at ${restaurant.next_open_time ?? 'next opening window'} IST`}
        </span>
      </p>
    </section>
  )
}
