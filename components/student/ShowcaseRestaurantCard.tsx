import Image from 'next/image'
import Link from 'next/link'
import { ArrowUpRight, Clock3, MapPin, Star } from 'lucide-react'

export type RestaurantListItem = Readonly<{
  id: string
  name: string
  cuisine: string
  city: string
  rating: number
  prepMinutes: number
  dishCount: number
  isOpen: boolean
  minPrice: number
}>

const currency = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
})

function restaurantImageForCuisine(cuisine: string): string {
  const normalized = cuisine.toLocaleLowerCase()
  if (normalized.includes('south indian') || normalized.includes('healthy')) {
    return '/food-images/menu/masala-dosa.png'
  }
  if (normalized.includes('biryani') || normalized.includes('north indian')) {
    return '/food-images/menu/vegetable-biryani.png'
  }
  if (normalized.includes('chinese')) {
    return '/food-images/noodles.jpg'
  }
  if (normalized.includes('dessert')) {
    return '/food-images/menu/gulab-jamun.jpg'
  }
  if (normalized.includes('seafood')) {
    return '/food-images/menu/chicken-curry-rice.jpg'
  }
  return '/food-images/menu/paneer-butter-masala.png'
}

export function ShowcaseRestaurantCard({
  restaurant,
}: Readonly<{ restaurant: RestaurantListItem }>) {
  return (
    <article
      className={`surface-card surface-card-hover group flex min-w-0 gap-3 p-3 ${
        restaurant.isOpen ? '' : 'opacity-[0.82]'
      }`}
    >
      <Link
        aria-label={`Open ${restaurant.name} menu`}
        className="relative h-[96px] w-[118px] shrink-0 overflow-hidden rounded-[14px] bg-swiggy-canvas"
        href={`/student/restaurants/${restaurant.id}`}
      >
        <Image
          alt=""
          className="object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          fill
          sizes="118px"
          src={restaurantImageForCuisine(restaurant.cuisine)}
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/15 to-transparent"
        />
        <span
          className={`absolute left-1.5 top-1.5 inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[8px] font-extrabold uppercase tracking-wide text-white backdrop-blur-sm ${
            restaurant.isOpen ? 'bg-emerald-600/90' : 'bg-black/60'
          }`}
        >
          <span
            aria-hidden="true"
            className={`size-1.5 rounded-full ${
              restaurant.isOpen ? 'bg-emerald-200' : 'bg-white/60'
            }`}
          />
          {restaurant.isOpen ? 'Open' : 'Closed'}
        </span>
        <span className="absolute inset-x-1.5 bottom-1.5 truncate text-left text-[9px] font-extrabold tracking-wide text-white">
          FROM {currency.format(restaurant.minPrice)}
        </span>
      </Link>

      <div className="flex min-w-0 flex-1 flex-col justify-between py-0.5">
        <div className="flex min-w-0 items-start gap-2">
          <div className="min-w-0 flex-1">
            <Link
              className="block truncate text-[15px] font-extrabold leading-tight text-[#02060C]"
              href={`/student/restaurants/${restaurant.id}`}
            >
              {restaurant.name}
            </Link>
            <p className="mt-1 truncate text-xs font-medium leading-4 text-[#686B78]">
              {restaurant.cuisine}
            </p>
          </div>
          <span className="inline-flex shrink-0 items-center gap-0.5 rounded-lg bg-[#1BA672] px-1.5 py-1 text-[10px] font-extrabold leading-none text-white shadow-[0_2px_6px_rgba(27,166,114,0.25)]">
            <Star aria-hidden="true" className="size-2.5 fill-white" />
            {restaurant.rating.toFixed(1)}
          </span>
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] font-medium text-[#686B78]">
          <span className="inline-flex items-center gap-1">
            <Clock3 aria-hidden="true" className="size-3 text-[#FF5200]" />
            {restaurant.prepMinutes} mins
          </span>
          <span aria-hidden="true" className="size-1 rounded-full bg-[#D7D9DE]" />
          <span className="inline-flex min-w-0 items-center gap-1 truncate">
            <MapPin aria-hidden="true" className="size-3 shrink-0 text-[#FF5200]" />
            {restaurant.city}
          </span>
          <span aria-hidden="true" className="size-1 rounded-full bg-[#D7D9DE]" />
          <span>
            {restaurant.dishCount} {restaurant.dishCount === 1 ? 'dish' : 'dishes'}
          </span>
        </div>

        <div className="mt-2.5 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1 rounded-full bg-swiggy-canvas px-2 py-1 text-[10px] font-bold text-[#4B4F57]">
            No delivery fee
          </span>
          <Link
            aria-label={`View menu for ${restaurant.name}`}
            className="inline-flex h-7 shrink-0 items-center gap-1 rounded-full border border-[#1BA672]/40 bg-white px-2.5 text-[10px] font-extrabold text-[#15805A] transition hover:bg-[#1BA672] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF5200]"
            href={`/student/restaurants/${restaurant.id}`}
          >
            VIEW MENU
            <ArrowUpRight aria-hidden="true" className="size-3" />
          </Link>
        </div>
      </div>
    </article>
  )
}
