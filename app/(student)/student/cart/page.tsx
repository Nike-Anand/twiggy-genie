'use client'

import { FormEvent, useState } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { useRouter } from 'next/navigation'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Minus, Plus, ShieldCheck, ShoppingBag, Sparkles, Trash2 } from 'lucide-react'
import { ErrorState } from '@/components/common/ErrorState'
import { LoadingState } from '@/components/common/LoadingState'
import { getDishImageUrl } from '@/components/student/foodImageCatalog'
import {
  ApiError,
  cartApi,
  cartQueryKeys,
  profileApi,
  profileQueryKeys,
} from '@/services/api/client'

const currency = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
})

export default function StudentCartPage() {
  const router = useRouter()
  const queryClient = useQueryClient()
  const [error, setError] = useState<string | null>(null)
  const [allergenInput, setAllergenInput] = useState('')

  const cartQuery = useQuery({
    queryKey: cartQueryKeys.all,
    queryFn: cartApi.get,
  })
  const profileQuery = useQuery({
    queryKey: profileQueryKeys.current,
    queryFn: profileApi.get,
  })

  const cart = cartQuery.data
  const profile = profileQuery.data

  const handleError = (err: unknown) => {
    if (err instanceof ApiError) {
      if (err.status === 401) {
        router.replace('/login')
        return
      }
      setError(err.message)
    } else {
      setError('Could not update your cart.')
    }
  }

  async function applyCart(updated: Awaited<ReturnType<typeof cartApi.get>>) {
    queryClient.setQueryData(cartQueryKeys.all, updated)
  }

  async function setQty(dishId: string, qty: number) {
    setError(null)
    const prev = queryClient.getQueryData<Awaited<ReturnType<typeof cartApi.get>>>(cartQueryKeys.all)
    if (prev) {
      const nextItems =
        qty <= 0
          ? prev.items.filter((i) => i.dish_id !== dishId)
          : prev.items.map((i) =>
              i.dish_id === dishId ? { ...i, qty, subtotal: i.price * qty } : i,
            )
      const nextTotal = nextItems.reduce((s, i) => s + i.subtotal, 0)
      queryClient.setQueryData(cartQueryKeys.all, {
        ...prev,
        items: nextItems,
        total: nextTotal,
      })
    }
    try {
      const updated =
        qty <= 0 ? await cartApi.removeItem(dishId) : await cartApi.setQty(dishId, qty)
      await applyCart(updated)
    } catch (err) {
      if (prev) queryClient.setQueryData(cartQueryKeys.all, prev)
      handleError(err)
    }
  }

  async function removeItem(dishId: string) {
    setError(null)
    const prev = queryClient.getQueryData<Awaited<ReturnType<typeof cartApi.get>>>(cartQueryKeys.all)
    if (prev) {
      const nextItems = prev.items.filter((i) => i.dish_id !== dishId)
      queryClient.setQueryData(cartQueryKeys.all, {
        ...prev,
        items: nextItems,
        total: nextItems.reduce((s, i) => s + i.subtotal, 0),
      })
    }
    try {
      await applyCart(await cartApi.removeItem(dishId))
    } catch (err) {
      if (prev) queryClient.setQueryData(cartQueryKeys.all, prev)
      handleError(err)
    }
  }

  async function addAllergen(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const value = allergenInput.trim()
    if (!value) return
    setError(null)
    try {
      await applyCart(await cartApi.addAllergens([value]))
      setAllergenInput('')
    } catch (err) {
      handleError(err)
    }
  }

  if (cartQuery.isLoading) {
    return <LoadingState label="Loading your cart..." />
  }
  if (cartQuery.isError || !cart) {
    return (
      <div className="space-y-3">
        <ErrorState message="We couldn't load your cart." />
        <button
          className="min-h-10 rounded-xl border border-[#E8DAD5] bg-white px-4 text-sm font-bold text-[#30231F]"
          onClick={() => void cartQuery.refetch()}
          type="button"
        >
          Try again
        </button>
      </div>
    )
  }

  const menuHref = cart.restaurant_id
    ? `/student/restaurants/${cart.restaurant_id}`
    : '/student/home'
  const totalItems = cart.items.reduce((total, item) => total + item.qty, 0)
  const allergenTags = Array.from(
    new Set([...(profile?.allergens ?? []), ...cart.extra_allergens]),
  )

  return (
    <div className="space-y-4 pb-[calc(190px+env(safe-area-inset-bottom))] pt-4">
      <Link
        className="inline-flex min-h-9 items-center gap-2 text-sm font-bold text-[#FE5300]"
        href={menuHref}
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        {cart.restaurant_name ? `Back to ${cart.restaurant_name}` : 'Back to restaurants'}
      </Link>

      <header className="rounded-2xl border border-[#F2D1C4] bg-gradient-to-br from-[#FFF7F2] to-[#F5F0FF] p-4 shadow-[0_4px_14px_rgba(80,48,38,0.06)]">
        <p className="text-[11px] font-bold uppercase tracking-[0.1em] text-[#FE5300]">
          Your cart
        </p>
        <h1 className="mt-1 text-xl font-extrabold text-[#110500]">
          {cart.restaurant_name ?? 'Cart'}
        </h1>
        <p className="mt-1 text-sm font-semibold text-[#30231F]">
          {totalItems} {totalItems === 1 ? 'item' : 'items'}
          {cart.eta_minutes ? ` · ETA ${cart.eta_minutes} min` : ''}
        </p>
        <p className="mt-1 text-xs text-[#635B56]">
          Budget {currency.format(cart.budget)} · policy checks run again at preview and place
          order.
        </p>
      </header>

      {cart.items.length === 0 ? (
        <section className="rounded-2xl border border-[#F2D1C4] bg-white p-5 text-center shadow-[0_3px_12px_rgba(80,48,38,0.05)]">
          <div className="mx-auto grid size-12 place-items-center rounded-full bg-[#FFF1E9] text-[#FE5300]">
            <ShoppingBag aria-hidden="true" className="size-6" />
          </div>
          <h2 className="mt-3 text-base font-extrabold text-[#110500]">Your cart is empty</h2>
          <p className="mt-1 text-sm text-[#635B56]">
            Add dishes from a restaurant menu or ask Genie what fits your diet.
          </p>
          <Link
            className="mt-4 inline-flex min-h-11 items-center justify-center rounded-xl bg-[#FE5300] px-5 text-sm font-extrabold text-white"
            href="/student/home"
          >
            Browse restaurants
          </Link>
        </section>
      ) : (
        <>
          <section aria-labelledby="cart-items-heading" className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-extrabold text-[#110500]" id="cart-items-heading">
                Items in your cart
              </h2>
              <span className="text-xs font-semibold text-[#635B56]">
                {totalItems} {totalItems === 1 ? 'item' : 'items'}
              </span>
            </div>
            {cart.items.map((item) => (
              <article
                className="rounded-2xl border border-[#F2D1C4] bg-white p-3.5 shadow-[0_3px_12px_rgba(80,48,38,0.05)]"
                key={item.dish_id}
              >
                <div className="flex min-w-0 items-start gap-3">
                  <div className="relative size-14 shrink-0 overflow-hidden rounded-xl border border-[#F1D4C8] bg-[#FFF7F2]">
                    <Image
                      alt={`${item.name} dish photo`}
                      className="object-cover"
                      fill
                      sizes="56px"
                      src={getDishImageUrl({ name: item.name })}
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 className="truncate text-sm font-extrabold text-[#17120F]">
                      {item.name}
                    </h3>
                    <p className="mt-1 text-xs text-[#635B56]">
                      {currency.format(item.price)} each · {item.prep_minutes} min prep
                    </p>
                    <p className="mt-1 text-xs font-bold text-[#30231F]">
                      {currency.format(item.subtotal)}
                    </p>
                  </div>
                  <div
                    aria-label={`${item.name} quantity`}
                    className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#FE5300] bg-[#FFF1E9] px-1.5 py-1 text-[#FE5300]"
                    role="group"
                  >
                    <button
                      aria-label={`Decrease ${item.name} quantity`}
                      className="grid size-7 place-items-center rounded-full"
                      onClick={() => void setQty(item.dish_id, item.qty - 1)}
                      type="button"
                    >
                      <Minus aria-hidden="true" className="size-3.5" />
                    </button>
                    <span aria-live="polite" className="min-w-4 text-center text-xs font-extrabold">
                      {item.qty}
                    </span>
                    <button
                      aria-label={`Increase ${item.name} quantity`}
                      className="grid size-7 place-items-center rounded-full"
                      onClick={() => void setQty(item.dish_id, item.qty + 1)}
                      type="button"
                    >
                      <Plus aria-hidden="true" className="size-3.5" />
                    </button>
                  </div>
                </div>
                <button
                  className="mt-2 inline-flex min-h-8 items-center gap-1.5 text-xs font-bold text-red-700"
                  onClick={() => void removeItem(item.dish_id)}
                  type="button"
                >
                  <Trash2 aria-hidden="true" className="size-3.5" />
                  Remove item
                </button>
              </article>
            ))}
          </section>

          <section
            aria-labelledby="cart-allergen-heading"
            className="rounded-2xl border border-[#F2D1C4] bg-white p-4 shadow-[0_3px_12px_rgba(80,48,38,0.05)]"
          >
            <h2
              className="flex items-center gap-1.5 text-base font-extrabold text-[#110500]"
              id="cart-allergen-heading"
            >
              <ShieldCheck aria-hidden="true" className="size-4 text-[#1BA672]" />
              Allergen checks
            </h2>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {profile ? (
                <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700">
                  Diet: {profile.diet}
                </span>
              ) : null}
              {allergenTags.length > 0 ? (
                allergenTags.map((allergen) => (
                  <span
                    className="rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-700"
                    key={allergen}
                  >
                    no {allergen}
                  </span>
                ))
              ) : (
                <span className="text-[11px] text-[#635B56]">No saved allergens.</span>
              )}
            </div>
            <form className="mt-3 flex gap-2" onSubmit={addAllergen}>
              <input
                aria-label="Add allergen to avoid for this cart"
                className="min-w-0 flex-1 rounded-xl border border-[#E8DAD5] bg-[#FFFCFA] px-3 py-2 text-xs text-[#17120F] outline-none focus:border-[#FE5300]"
                onChange={(event) => setAllergenInput(event.target.value)}
                placeholder="Add an allergen to avoid (e.g. peanut)"
                value={allergenInput}
              />
              <button
                className="rounded-xl border border-[#FE5300] px-3 text-xs font-bold text-[#FE5300] disabled:opacity-50"
                disabled={!allergenInput.trim()}
                type="submit"
              >
                Add
              </button>
            </form>
            <p className="mt-2 text-[11px] leading-5 text-[#635B56]">
              Chat can add allergens but never remove them. Adding a new allergen bumps the cart
              version and voids any earlier preview.
            </p>
          </section>

          <section
            aria-labelledby="cart-bill-heading"
            className="rounded-2xl border border-[#F2D1C4] bg-white p-4 shadow-[0_3px_12px_rgba(80,48,38,0.05)]"
          >
            <h2 className="text-base font-extrabold text-[#110500]" id="cart-bill-heading">
              Bill summary
            </h2>
            <dl className="mt-3 space-y-2.5 border-t border-[#F4D6CA] pt-3 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-[#635B56]">Items subtotal</dt>
                <dd className="font-semibold text-[#17120F]">{currency.format(cart.total)}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-[#635B56]">ETA</dt>
                <dd className="font-semibold text-[#17120F]">
                  {cart.eta_minutes ? `${cart.eta_minutes} min` : 'Unavailable'}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-[#635B56]">Budget</dt>
                <dd className="font-semibold text-[#17120F]">
                  {cart.budget > 0 ? currency.format(cart.budget) : 'Not set'}
                </dd>
              </div>
              <div className="flex justify-between gap-3 border-t border-[#F4D6CA] pt-3 text-base font-extrabold">
                <dt className="text-[#110500]">Estimated total</dt>
                <dd className="text-[#110500]">{currency.format(cart.total)}</dd>
              </div>
            </dl>
            {cart.budget > 0 ? (
              <div className="mt-3">
                <div className="flex items-center justify-between text-[11px] font-semibold text-[#635B56]">
                  <span>Budget used</span>
                  <span>
                    {Math.min(100, Math.round((cart.total / cart.budget) * 100))}% of{' '}
                    {currency.format(cart.budget)}
                  </span>
                </div>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-swiggy-canvas">
                  <div
                    className={`h-full rounded-full transition-[width] duration-500 ${
                      cart.total / cart.budget > 0.85
                        ? 'bg-gradient-to-r from-amber-400 to-[#FE5300]'
                        : 'bg-gradient-to-r from-[#1BA672] to-emerald-400'
                    }`}
                    style={{
                      width: `${Math.min(100, Math.round((cart.total / cart.budget) * 100))}%`,
                    }}
                  />
                </div>
              </div>
            ) : null}
            <p className="mt-3 text-[11px] leading-5 text-[#635B56]">
              No delivery fee is added by Twiggy. Genie re-checks diet, allergens, budget, ETA
              and opening hours before placing the order.
            </p>
          </section>

          {error ? (
            <p
              className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs leading-5 text-red-800"
              role="alert"
            >
              {error}
            </p>
          ) : null}

          <div className="safe-bottom fixed bottom-[calc(78px+env(safe-area-inset-bottom))] left-1/2 z-40 w-full max-w-[430px] -translate-x-1/2 border-t border-swiggy-border/80 bg-white/95 px-4 pt-3 shadow-[0_-8px_30px_rgba(2,6,12,0.08)] backdrop-blur-xl">
            <div className="flex items-center gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-[10px] font-extrabold uppercase tracking-[0.08em] text-swiggy-muted">
                  Estimated total
                </p>
                <p className="text-lg font-extrabold leading-tight text-swiggy-ink">
                  {currency.format(cart.total)}
                </p>
              </div>
              <button
                className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#FE5300] to-[#FF7A1A] px-4 py-3 text-sm font-extrabold text-white shadow-[0_6px_16px_rgba(254,83,0,0.25)] transition hover:brightness-105 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FE5300] disabled:cursor-not-allowed disabled:opacity-50"
                onClick={() => window.dispatchEvent(new CustomEvent('twiggy:genie-checkout'))}
                type="button"
              >
                <Sparkles aria-hidden="true" className="size-4" />
                Checkout with Genie
              </button>
            </div>
            <p className="mt-1.5 text-center text-[10px] text-[#635B56]">
              Genie shows a safety receipt and asks you to confirm before placing the order.
            </p>
          </div>
        </>
      )}
    </div>
  )
}
