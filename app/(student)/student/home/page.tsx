'use client'

import { useMemo, useState, useEffect } from 'react'
import { ArrowRight, ChevronDown, Sparkles, Wallet, Zap } from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { EmptyState } from '@/components/common/EmptyState'
import { ErrorState } from '@/components/common/ErrorState'
import { CuisineRail } from '@/components/student/CuisineRail'
import { HomeFilterBar } from '@/components/student/HomeFilterBar'
import { ShowcaseRestaurantCard, type RestaurantListItem } from '@/components/student/ShowcaseRestaurantCard'
import { StudentHomeHeader } from '@/components/student/StudentHomeHeader'
import { profileApi, profileQueryKeys, searchApi } from '@/services/api/client'
import type { SearchDishItem } from '@/types/api'

function groupRestaurants(items: SearchDishItem[]): RestaurantListItem[] {
  const byRestaurant = new Map<string, RestaurantListItem>()
  for (const item of items) {
    const existing = byRestaurant.get(item.restaurant.id)
    if (!existing) {
      byRestaurant.set(item.restaurant.id, {
        id: item.restaurant.id,
        name: item.restaurant.name,
        cuisine: item.restaurant.cuisine,
        city: item.restaurant.city,
        rating: item.restaurant.rating,
        prepMinutes: item.eta_minutes,
        dishCount: 1,
        isOpen: item.restaurant.is_open,
        minPrice: item.price,
      })
    } else {
      byRestaurant.set(item.restaurant.id, {
        ...existing,
        prepMinutes: Math.min(existing.prepMinutes, item.eta_minutes),
        dishCount: existing.dishCount + 1,
        minPrice: Math.min(existing.minPrice, item.price),
      })
    }
  }
  return Array.from(byRestaurant.values())
}

function relaxedLabel(constraint: string | null): string {
  if (constraint === 'max_price') return 'budget'
  if (constraint === 'max_eta') return 'delivery time'
  if (constraint === 'min_rating') return 'rating'
  return constraint ?? 'a constraint'
}

function RestaurantListSkeleton() {
  return (
    <div aria-label="Loading restaurants" className="space-y-3" role="status">
      {[0, 1, 2, 3].map((index) => (
        <div className="surface-card flex gap-3 p-3" key={index}>
          <div className="skeleton h-[96px] w-[118px] shrink-0 rounded-[14px]" />
          <div className="flex flex-1 flex-col justify-between py-1">
            <div className="space-y-2">
              <div className="skeleton h-3.5 w-3/4 rounded-full" />
              <div className="skeleton h-2.5 w-1/2 rounded-full" />
            </div>
            <div className="skeleton h-2.5 w-full rounded-full" />
            <div className="flex items-center justify-between">
              <div className="skeleton h-5 w-16 rounded-full" />
              <div className="skeleton h-6 w-24 rounded-full" />
            </div>
          </div>
        </div>
      ))}
    </div>
  )
}

export default function StudentHomePage() {
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [selectedCuisine, setSelectedCuisine] = useState('All')
  const [vegetarianOnly, setVegetarianOnly] = useState(false)
  const [openOnly, setOpenOnly] = useState(false)
  const [lowPriceFirst, setLowPriceFirst] = useState(false)
  const [fastDeliveryOnly, setFastDeliveryOnly] = useState(false)
  const [ratingsOnly, setRatingsOnly] = useState(false)
  const [under200Only, setUnder200Only] = useState(false)
  const [visibleCount, setVisibleCount] = useState(12)

  useEffect(() => {
    const timeout = window.setTimeout(() => setDebouncedSearch(search), 300)
    return () => window.clearTimeout(timeout)
  }, [search])

  const profileQuery = useQuery({
    queryKey: profileQueryKeys.current,
    queryFn: profileApi.get,
  })

  const filters = {
    q: debouncedSearch.trim() || undefined,
    cuisine: selectedCuisine === 'All' ? undefined : selectedCuisine,
    veg: vegetarianOnly || undefined,
    max_price: under200Only ? 200 : undefined,
    max_eta: fastDeliveryOnly ? 30 : undefined,
    min_rating: ratingsOnly ? 4 : undefined,
    open_only: openOnly || undefined,
  }

  const searchQuery = useQuery({
    queryKey: ['search', filters],
    queryFn: () => searchApi.search(filters),
  })

  const result = searchQuery.data
  const isNearMiss =
    Boolean(result) && result!.results.length === 0 && result!.near_misses.length > 0
  const displayItems = result
    ? result.results.length > 0
      ? result.results
      : result.near_misses
    : []

  const visibleRestaurants = useMemo(() => {
    const grouped = groupRestaurants(displayItems)
    const sorted = lowPriceFirst
      ? grouped.sort((left, right) => left.minPrice - right.minPrice)
      : grouped.sort((left, right) => right.rating - left.rating)
    return sorted.sort((left, right) => Number(right.isOpen) - Number(left.isOpen))
  }, [displayItems, lowPriceFirst])

  const excludedTotal = result
    ? Object.values(result.excluded_counts).reduce((sum, count) => sum + count, 0)
    : 0
  const allClosed =
    visibleRestaurants.length > 0 && visibleRestaurants.every((restaurant) => !restaurant.isOpen)

  const resetVisibleCount = () => setVisibleCount(12)

  return (
    <div className="-mx-4 bg-white">
      <StudentHomeHeader
        onSearchChange={(value) => {
          setSearch(value)
          resetVisibleCount()
        }}
        onToggleVegetarian={() => {
          setVegetarianOnly((current) => !current)
          resetVisibleCount()
        }}
        search={search}
        vegetarianOnly={vegetarianOnly}
      />

      <div className="space-y-5 px-4 pb-4 pt-4">
        <div
          aria-label="Food delivery preferences"
          className="grid grid-cols-2 gap-2"
          role="group"
        >
          {[
            {
              label: 'UNDER ₹200',
              active: under200Only,
              onToggle: () => setUnder200Only((c) => !c),
              icon: Wallet,
            },
            {
              label: 'FAST DELIVERY',
              active: fastDeliveryOnly,
              onToggle: () => setFastDeliveryOnly((c) => !c),
              icon: Zap,
            },
          ].map((filter) => {
            const Icon = filter.icon
            return (
              <button
                aria-pressed={filter.active}
                className={`flex min-h-11 items-center justify-center gap-1.5 rounded-2xl border px-2 text-[11px] font-extrabold tracking-wide transition ${
                  filter.active
                    ? 'border-[#FF5200]/30 bg-[#FFF3EC] text-[#FF5200] shadow-[0_4px_12px_rgba(255,82,0,0.10)]'
                    : 'border-swiggy-border bg-white text-[#2A2D33] hover:border-[#D5D9DF] hover:bg-[#FAFBFC]'
                }`}
                key={filter.label}
                onClick={() => {
                  filter.onToggle()
                  resetVisibleCount()
                }}
                type="button"
              >
                <Icon
                  aria-hidden="true"
                  className={`size-3.5 ${filter.active ? 'text-[#FF5200]' : 'text-swiggy-muted'}`}
                />
                {filter.label}
              </button>
            )
          })}
        </div>

        <CuisineRail
          onSelectCategory={(category) => {
            setSelectedCuisine((current) => (current === category ? 'All' : category))
            resetVisibleCount()
          }}
          selectedCategory={selectedCuisine}
        />

        <HomeFilterBar
          fastDeliveryOnly={fastDeliveryOnly}
          lowPriceFirst={lowPriceFirst}
          onToggleFastDelivery={() => {
            setFastDeliveryOnly((current) => !current)
            resetVisibleCount()
          }}
          onToggleOpenOnly={() => {
            setOpenOnly((current) => !current)
            resetVisibleCount()
          }}
          onToggleRatings={() => {
            setRatingsOnly((current) => !current)
            resetVisibleCount()
          }}
          onToggleSort={() => {
            setLowPriceFirst((current) => !current)
            resetVisibleCount()
          }}
          onToggleVegetarian={() => {
            setVegetarianOnly((current) => !current)
            resetVisibleCount()
          }}
          openOnly={openOnly}
          ratingsOnly={ratingsOnly}
          vegetarianOnly={vegetarianOnly}
        />

        <section
          aria-label="Ask Twiggy Genie"
          className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#0b2b17] via-[#113a20] to-[#1c5630] p-4 text-white shadow-[0_12px_30px_rgba(11,43,23,0.24)]"
        >
          <div
            aria-hidden="true"
            className="absolute -right-8 -top-10 size-32 rounded-full bg-[#FF5200]/25 blur-2xl"
          />
          <div
            aria-hidden="true"
            className="absolute -bottom-12 left-10 size-28 rounded-full bg-emerald-300/15 blur-2xl"
          />
          <div className="relative flex items-center gap-3">
            <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-white/10 ring-1 ring-white/15">
              <Sparkles aria-hidden="true" className="size-5 text-[#FF9A62]" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-extrabold tracking-tight">
                Not sure what to eat?
              </p>
              <p className="mt-0.5 text-[11px] leading-4 text-white/70">
                Ask Genie — it checks diet, allergens, budget, ETA and open hours for you.
              </p>
            </div>
            <button
              className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-full bg-white px-3 text-[11px] font-extrabold text-[#0b2b17] shadow-sm transition hover:bg-[#FFF4EC] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              onClick={() => window.dispatchEvent(new CustomEvent('twiggy:open-genie'))}
              type="button"
            >
              Ask Genie
              <ArrowRight aria-hidden="true" className="size-3.5" />
            </button>
          </div>
        </section>

        <section aria-label="Restaurants" className="space-y-3" id="restaurants">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-lg font-extrabold tracking-tight text-[#02060C]">
              Top restaurants in {profileQuery.data?.city ?? 'your city'}
            </h2>
            <span className="shrink-0 text-[10px] font-semibold text-[#686B78]">
              {Math.min(visibleCount, visibleRestaurants.length)} / {visibleRestaurants.length}
            </span>
          </div>

          {allClosed ? (
            <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] leading-4 text-amber-900">
              All restaurants in {profileQuery.data?.city ?? 'your city'} are closed right now.
              Most kitchens open 10:00–23:00 IST; Mumbai, Hyderabad and Chennai also have
              late-night restaurants open 18:00–02:00 IST.
            </p>
          ) : null}

          {excludedTotal > 0 ? (
            <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11px] leading-4 text-emerald-800">
              Diet and allergen checks excluded {excludedTotal}{' '}
              {excludedTotal === 1 ? 'dish' : 'dishes'} from this view.
            </p>
          ) : null}

          {isNearMiss ? (
            <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] leading-4 text-amber-900">
              Nothing matches exactly. Showing honest near misses with relaxed{' '}
              {relaxedLabel(result?.relaxed_constraint ?? null)}. Diet and allergens are never
              relaxed.
            </p>
          ) : null}

          {searchQuery.isLoading ? (
            <RestaurantListSkeleton />
          ) : searchQuery.isError ? (
            <div className="space-y-2">
              <ErrorState message="We couldn't load restaurants. Please try again." />
              <button
                className="min-h-9 rounded-lg border border-[#E8DAD5] bg-white px-3 text-xs font-bold"
                onClick={() => void searchQuery.refetch()}
                type="button"
              >
                Retry
              </button>
            </div>
          ) : visibleRestaurants.length ? (
            <>
              <div className="space-y-3">
                {visibleRestaurants.slice(0, visibleCount).map((restaurant, index) => (
                  <div
                    className="animate-[fadeIn_320ms_ease_both]"
                    key={restaurant.id}
                    style={{ animationDelay: `${Math.min(index, 5) * 35}ms` }}
                  >
                    <ShowcaseRestaurantCard restaurant={restaurant} />
                  </div>
                ))}
              </div>
              {visibleCount < visibleRestaurants.length ? (
                <button
                  className="flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl border border-swiggy-border bg-white text-sm font-bold text-[#02060C] shadow-sm transition hover:border-[#FF5200]/30 hover:bg-[#FFF9F5] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF5200]"
                  onClick={() => setVisibleCount((current) => current + 12)}
                  type="button"
                >
                  Show more restaurants
                  <ChevronDown aria-hidden="true" className="size-4 text-[#686B78]" />
                </button>
              ) : null}
            </>
          ) : (
            <EmptyState
              title="No matching restaurants"
              description="Try another search or filter. Your diet and allergen checks stay active."
            />
          )}
        </section>
      </div>
    </div>
  )
}
