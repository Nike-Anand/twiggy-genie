'use client'

import { useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { useParams, useRouter } from 'next/navigation'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Star, Utensils } from 'lucide-react'
import { EmptyState } from '@/components/common/EmptyState'
import { ErrorState } from '@/components/common/ErrorState'
import { Toast } from '@/components/common/Toast'
import { AddToCartButton } from '@/components/student/AddToCartButton'
import { DishSearchInput } from '@/components/student/DishSearchInput'
import { FloatingCartBar } from '@/components/student/FloatingCartBar'
import { RestaurantSummaryCard } from '@/components/student/RestaurantSummaryCard'
import { getDishImageUrl } from '@/components/student/foodImageCatalog'
import {
  ApiError,
  cartApi,
  cartQueryKeys,
  getUserFacingError,
  menuQueryKeys,
  restaurantsApi,
} from '@/services/api/client'
import type { CartView } from '@/types/api'

const currency = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
})

type MenuFilter = 'ALL' | 'VEG' | 'NONVEG'

const filterOptions: ReadonlyArray<{
  label: string
  value: MenuFilter
  marker: 'all' | 'veg' | 'nonveg'
}> = [
  { label: 'All', value: 'ALL', marker: 'all' },
  { label: 'Veg only', value: 'VEG', marker: 'veg' },
  { label: 'Non-Veg', value: 'NONVEG', marker: 'nonveg' },
]

function reasonLabel(code: string): string {
  if (code === 'DIET_BLOCKED') return 'Not allowed for your diet'
  if (code === 'ALLERGEN_BLOCKED') return 'Matches an allergen you avoid'
  return code.replaceAll('_', ' ').toLowerCase()
}

export default function RestaurantDetailPage() {
  const params = useParams<{ restaurantId: string }>()
  const restaurantId = params.restaurantId
  const router = useRouter()
  const queryClient = useQueryClient()
  const [dishSearch, setDishSearch] = useState('')
  const [menuFilter, setMenuFilter] = useState<MenuFilter>('ALL')
  const [toast, setToast] = useState<{
    message: string
    tone?: 'error' | 'success' | 'info'
  } | null>(null)
  const [replaceDishId, setReplaceDishId] = useState<string | null>(null)
  const seqRef = useRef(0)
  const queueRef = useRef<Promise<void>>(Promise.resolve())

  const menuQuery = useQuery({
    queryKey: menuQueryKeys.detail(restaurantId),
    queryFn: () => restaurantsApi.menu(restaurantId),
    enabled: Boolean(restaurantId),
    staleTime: 5 * 60_000,
  })
  const cartQuery = useQuery({
    queryKey: cartQueryKeys.all,
    queryFn: cartApi.get,
  })

  const menu = menuQuery.data
  const cart = cartQuery.data
  const cartMatchesRestaurant = cart?.restaurant_id === restaurantId

  const quantities = useMemo(() => {
    const map: Record<string, number> = {}
    if (cart && cartMatchesRestaurant) {
      for (const item of cart.items) map[item.dish_id] = item.qty
    }
    return map
  }, [cart, cartMatchesRestaurant])

  const visibleDishes = useMemo(() => {
    const query = dishSearch.trim().toLocaleLowerCase()
    return (menu?.dishes ?? []).filter((dish) => {
      const matchesSearch =
        query.length === 0 || dish.name.toLocaleLowerCase().includes(query)
      const matchesFilter =
        menuFilter === 'ALL' ||
        (menuFilter === 'VEG' && dish.veg_type === 'veg') ||
        (menuFilter === 'NONVEG' && dish.veg_type !== 'veg')
      return matchesSearch && matchesFilter
    })
  }, [dishSearch, menu?.dishes, menuFilter])

  const handleCartError = (err: unknown) => {
    if (err instanceof ApiError && err.status === 401) {
      router.replace('/login')
      return
    }
    setToast({ tone: 'error', message: getUserFacingError(err, 'Could not update your cart.') })
  }

  function assertBudget(nextTotal: number, budget: number): boolean {
    if (budget > 0 && nextTotal > budget) {
      setToast({
        tone: 'error',
        message: `Budget limit exceeded — your cart allows up to ${currency.format(budget)} and this would make it ${currency.format(nextTotal)}. Remove an item or raise your budget in Profile.`,
      })
      return false
    }
    return true
  }

  function enqueueCartUpdate(
    optimistic: CartView,
    rollback: CartView,
    request: () => Promise<CartView>,
  ) {
    const seq = ++seqRef.current
    queryClient.setQueryData(cartQueryKeys.all, optimistic)
    queueRef.current = queueRef.current.then(async () => {
      try {
        const updated = await request()
        if (seq === seqRef.current) {
          queryClient.setQueryData(cartQueryKeys.all, updated)
        }
      } catch (err) {
        handleCartError(err)
        if (seq === seqRef.current) {
          queryClient.setQueryData(cartQueryKeys.all, rollback)
          void queryClient.invalidateQueries({ queryKey: cartQueryKeys.all })
        }
      }
    })
  }

  function readCart(): CartView | undefined {
    return queryClient.getQueryData<CartView>(cartQueryKeys.all) ?? cart
  }

  function addDish(dishId: string, replaceCart = false) {
    if (!menu) return
    const dish = menu.dishes.find((item) => item.dish_id === dishId)
    if (!dish) return
    setToast(null)
    const prev = readCart()
    if (!prev) return
    const replacing = Boolean(
      prev.restaurant_id && prev.restaurant_id !== restaurantId && prev.items.length > 0,
    )
    if (replacing && !replaceCart) {
      setReplaceDishId(dishId)
      setToast({
        tone: 'info',
        message:
          'Your cart has items from another restaurant. Replace your cart or keep the current one.',
      })
      return
    }
    const baseItems = replacing ? [] : prev.items
    const baseTotal = baseItems.reduce((sum, item) => sum + item.subtotal, 0)
    if (!assertBudget(baseTotal + dish.price, prev.budget)) return
    const existing = baseItems.find((item) => item.dish_id === dishId)
    const nextItems = existing
      ? baseItems.map((item) =>
          item.dish_id === dishId
            ? { ...item, qty: item.qty + 1, subtotal: item.price * (item.qty + 1) }
            : item,
        )
      : [
          ...baseItems,
          {
            dish_id: dish.dish_id,
            name: dish.name,
            price: dish.price,
            qty: 1,
            subtotal: dish.price,
            prep_minutes: dish.prep_minutes,
          },
        ]
    const nextTotal = nextItems.reduce((sum, item) => sum + item.subtotal, 0)
    const optimistic: CartView = {
      ...prev,
      restaurant_id: restaurantId,
      restaurant_name: menu.restaurant.name,
      items: nextItems,
      total: nextTotal,
      eta_minutes: replacing ? null : prev.eta_minutes,
      version: prev.version + 1,
    }
    setReplaceDishId(null)
    enqueueCartUpdate(optimistic, prev, () =>
      cartApi.addItem({
        dish_id: dishId,
        qty: 1,
        replace_cart: replaceCart || undefined,
      }),
    )
  }

  function changeQty(dishId: string, qty: number) {
    setToast(null)
    const prev = readCart()
    if (!prev) return
    const item = prev.items.find((line) => line.dish_id === dishId)
    if (!item) return
    if (qty > item.qty && !assertBudget(prev.total + item.price * (qty - item.qty), prev.budget)) {
      return
    }
    const nextItems =
      qty <= 0
        ? prev.items.filter((line) => line.dish_id !== dishId)
        : prev.items.map((line) =>
            line.dish_id === dishId
              ? { ...line, qty, subtotal: line.price * qty }
              : line,
          )
    const nextTotal = nextItems.reduce((sum, line) => sum + line.subtotal, 0)
    const optimistic: CartView = {
      ...prev,
      items: nextItems,
      total: nextTotal,
      restaurant_id: nextItems.length > 0 ? prev.restaurant_id : null,
      restaurant_name: nextItems.length > 0 ? prev.restaurant_name : null,
      eta_minutes: nextItems.length > 0 ? prev.eta_minutes : null,
      version: prev.version + 1,
    }
    enqueueCartUpdate(optimistic, prev, () =>
      qty <= 0 ? cartApi.removeItem(dishId) : cartApi.setQty(dishId, qty),
    )
  }

  if (menuQuery.isLoading) {
    return (
      <div className="space-y-4 pt-4" role="status" aria-label="Loading menu">
        <div className="skeleton h-4 w-28 rounded-full" />
        <div className="surface-card space-y-3 p-4">
          <div className="skeleton h-6 w-2/3 rounded-full" />
          <div className="skeleton h-3 w-1/2 rounded-full" />
          <div className="flex gap-2 pt-1">
            <div className="skeleton h-7 w-16 rounded-full" />
            <div className="skeleton h-7 w-20 rounded-full" />
            <div className="skeleton h-7 w-24 rounded-full" />
          </div>
        </div>
        {[0, 1, 2, 3].map((index) => (
          <div className="surface-card flex gap-3 p-4" key={index}>
            <div className="flex-1 space-y-2">
              <div className="skeleton h-4 w-2/3 rounded-full" />
              <div className="skeleton h-3 w-1/2 rounded-full" />
              <div className="skeleton h-3 w-1/3 rounded-full" />
              <div className="skeleton h-4 w-16 rounded-full" />
            </div>
            <div className="skeleton h-16 w-20 shrink-0 rounded-xl" />
          </div>
        ))}
      </div>
    )
  }
  if (menuQuery.isError || !menu) {
    return (
      <div className="space-y-5">
        <Link
          className="inline-flex items-center gap-2 text-sm font-semibold text-swiggy-orange"
          href="/student/home"
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          Back to restaurants
        </Link>
        <ErrorState message="We couldn't find this restaurant." />
      </div>
    )
  }

  const restaurant = menu.restaurant
  const canAddItems = restaurant.is_open

  return (
    <div className="space-y-6 pt-4">
      {toast ? (
        <Toast
          message={toast.message}
          onDismiss={() => setToast(null)}
          tone={toast.tone}
        />
      ) : null}
      <Link
        className="inline-flex items-center gap-2 text-sm font-semibold text-swiggy-orange"
        href="/student/home"
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        All restaurants
      </Link>

      <RestaurantSummaryCard dishCount={menu.dishes.length} restaurant={restaurant} />

      <p className="sr-only" id="menu-add-disabled-reason">
        Adding items is disabled when the restaurant is closed or a dish is blocked by policy.
      </p>

      {!restaurant.is_open ? (
        <p className="rounded-xl bg-swiggy-orange-soft p-3 text-sm text-swiggy-ink">
          This restaurant is closed right now
          {restaurant.next_open_time ? ` and opens at ${restaurant.next_open_time} IST` : ''}.
          Ask Genie for open alternatives.
        </p>
      ) : null}

      {replaceDishId ? (
        <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
          <p>Your cart holds items from another restaurant.</p>
          <div className="flex gap-2">
            <button
              className="min-h-9 rounded-lg bg-[#FE5300] px-3 font-bold text-white"
              onClick={() => addDish(replaceDishId, true)}
              type="button"
            >
              Replace cart
            </button>
            <button
              className="min-h-9 rounded-lg border border-amber-300 bg-white px-3 font-bold text-amber-900"
              onClick={() => {
                setReplaceDishId(null)
                setToast(null)
              }}
              type="button"
            >
              Keep current cart
            </button>
          </div>
        </div>
      ) : null}

      <section
        aria-labelledby="restaurant-menu-heading"
        className="space-y-4"
        id="menu-items"
      >
        <div>
          <h2
            className="text-xl font-extrabold text-swiggy-ink"
            id="restaurant-menu-heading"
          >
            Explore the menu
          </h2>
          <p className="mt-1 text-sm text-swiggy-muted">
            Dishes are checked against your diet and allergens before they can be added.
          </p>
        </div>

        <DishSearchInput onChange={setDishSearch} value={dishSearch} />

        <div
          aria-label="Menu item filters"
          className="-mx-1 flex min-w-0 gap-2 overflow-x-auto overscroll-x-contain px-1 pb-2 scroll-px-3 no-scrollbar"
          role="group"
        >
          {filterOptions.map(({ label, value, marker }) => (
            <button
              aria-pressed={menuFilter === value}
              className={`inline-flex min-h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 text-[11px] font-bold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF5200] ${
                menuFilter === value
                  ? 'border-[#FF5200] bg-[#FF5200] text-white shadow-[0_4px_12px_rgba(255,82,0,0.22)]'
                  : 'border-swiggy-border bg-white text-[#4B4F57] hover:border-[#FF5200]/30 hover:bg-[#FFF9F5]'
              }`}
              key={value}
              onClick={() => setMenuFilter(value)}
              type="button"
            >
              {marker === 'veg' ? (
                <span aria-hidden="true" className="size-2.5 rounded-full bg-[#16A34A]" />
              ) : marker === 'nonveg' ? (
                <span aria-hidden="true" className="size-2.5 rounded-full bg-[#DC2626]" />
              ) : (
                <Utensils aria-hidden="true" className="size-3.5" />
              )}
              {label}
            </button>
          ))}
        </div>

        {menu.dishes.length === 0 ? (
          <EmptyState
            title="No menu items listed"
            description="Please check back later."
          />
        ) : visibleDishes.length === 0 ? (
          <EmptyState
            title="No dishes match your search"
            description="Try searching for a different dish or filter."
          />
        ) : (
          <div className="space-y-3">
            {visibleDishes.map((dish) => {
              const quantity = quantities[dish.dish_id] ?? 0
              const vegetarian = dish.veg_type === 'veg'
              return (
                <article
                  className={`surface-card surface-card-hover flex items-start justify-between gap-3 p-3.5 ${
                    dish.eligible ? '' : 'bg-[#FBFBFC]'
                  }`}
                  key={dish.dish_id}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span
                        aria-label={vegetarian ? 'Vegetarian' : 'Non-Vegetarian'}
                        className={`grid size-3.5 shrink-0 place-items-center rounded-[3px] border ${
                          vegetarian ? 'border-[#16A34A]' : 'border-[#DC2626]'
                        }`}
                        role="img"
                      >
                        <span
                          className={`size-1.5 rounded-full ${
                            vegetarian ? 'bg-[#16A34A]' : 'bg-[#DC2626]'
                          }`}
                        />
                      </span>
                      <h3 className="min-w-0 truncate font-bold text-swiggy-ink">
                        {dish.name}
                      </h3>
                    </div>
                    <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-swiggy-muted">
                      <span className="inline-flex items-center gap-0.5 font-semibold text-swiggy-ink">
                        <Star aria-hidden="true" className="size-3 fill-[#1BA672] text-[#1BA672]" />
                        {dish.rating.toFixed(1)}
                      </span>
                      <span>· {dish.prep_minutes} min prep</span>
                      <span>· Spice {dish.spice_level}/5</span>
                      {dish.jain_friendly ? <span>· Jain friendly</span> : null}
                    </p>
                    {dish.allergens.length > 0 ? (
                      <p className="mt-1 text-[11px] text-[#635B56]">
                        Contains: {dish.allergens.join(', ')}
                      </p>
                    ) : null}
                    {!dish.eligible ? (
                      <p className="mt-1 text-[11px] font-semibold text-red-700">
                        Blocked: {dish.policy_reasons.map(reasonLabel).join(', ')}
                      </p>
                    ) : null}
                    <p className="mt-2 text-sm font-semibold text-swiggy-ink">
                      {currency.format(dish.price)}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col items-center gap-2">
                    <div
                      className={`relative h-[64px] w-[82px] overflow-hidden rounded-xl border border-swiggy-border bg-swiggy-canvas ${
                        dish.eligible ? '' : 'grayscale opacity-60'
                      }`}
                    >
                      <Image
                        alt={`${dish.name} dish photo`}
                        className="object-cover"
                        fill
                        sizes="82px"
                        src={getDishImageUrl(dish)}
                      />
                    </div>
                    <AddToCartButton
                      canAdd={canAddItems && Boolean(cart)}
                      disabledDescriptionId="menu-add-disabled-reason"
                      isAvailable={dish.eligible}
                      itemName={dish.name}
                      onAdd={() => addDish(dish.dish_id)}
                      onDecrement={() => changeQty(dish.dish_id, quantity - 1)}
                      onIncrement={() => changeQty(dish.dish_id, quantity + 1)}
                      quantity={quantity}
                    />
                  </div>
                </article>
              )
            })}
          </div>
        )}
      </section>

      <FloatingCartBar />
    </div>
  )
}
