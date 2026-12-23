import Image from 'next/image'
import Link from 'next/link'
import { MapPin, Star } from 'lucide-react'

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
    <article className="flex min-w-0 gap-2.5 bg-white py-3">
      <Link
        aria-label={`Open ${restaurant.name} menu`}
        className="relative h-[88px] w-[112px] shrink-0 overflow-hidden rounded-2xl bg-swiggy-canvas"
        href={`/student/restaurants/${restaurant.id}`}
      >
        <Image
          alt=""
          className="object-cover"
          fill
          sizes="112px"
          src={restaurantImageForCuisine(restaurant.cuisine)}
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent"
        />
        <span className="absolute inset-x-1.5 bottom-1.5 truncate text-center text-[9px] font-extrabold text-white">
          {restaurant.isOpen ? 'OPEN' : 'CLOSED'} · FROM {currency.format(restaurant.minPrice)}
        </span>
      </Link>
      <div className="flex min-w-0 flex-1 flex-col justify-center">
        <div className="flex min-w-0 items-center gap-1.5">
          <div className="min-w-0 flex-1">
            <Link
              className="block truncate text-[15px] font-extrabold leading-tight text-[#02060C]"
              href={`/student/restaurants/${restaurant.id}`}
            >
              {restaurant.name}
            </Link>
            <p className="mt-1 truncate text-xs leading-4 text-[#686B78]">
              {restaurant.prepMinutes} mins · {restaurant.cuisine}
            </p>
          </div>
          <span className="inline-flex shrink-0 items-center gap-0.5 rounded-md bg-[#1BA672] px-1.5 py-1 text-[9px] font-bold leading-none text-white">
            <Star aria-hidden="true" className="size-2.5 fill-white" />
            {restaurant.rating.toFixed(1)}
          </span>
        </div>
        <div className="mt-2 flex min-w-0 items-center gap-1.5">
          <p className="flex min-w-0 flex-1 items-center gap-1 truncate text-xs text-[#686B78]">
            <MapPin aria-hidden="true" className="size-3 shrink-0 text-[#FF5200]" />
            <span className="truncate">
              {restaurant.city} · {restaurant.dishCount}{' '}
              {restaurant.dishCount === 1 ? 'dish' : 'dishes'}
            </span>
          </p>
          <Link
            aria-label={`View menu for ${restaurant.name}`}
            className="h-7 shrink-0 rounded-md border border-[#1BA672] bg-white px-2.5 text-[10px] font-extrabold leading-7 text-[#15805A]"
            href={`/student/restaurants/${restaurant.id}`}
            style={{ fontSize: '10px', fontWeight: 800 }}
          >
            VIEW
          </Link>
        </div>
      </div>
    </article>
  )
}
