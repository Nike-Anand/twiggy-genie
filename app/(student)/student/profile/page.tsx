'use client'

import { FormEvent, useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Bell,
  ChevronRight,
  LogOut,
  MapPin,
  ReceiptText,
  Salad,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  UtensilsCrossed,
  Wallet,
} from 'lucide-react'
import { ErrorState } from '@/components/common/ErrorState'
import {
  authApi,
  cartQueryKeys,
  orderQueryKeys,
  ordersApi,
  profileApi,
  profileQueryKeys,
} from '@/services/api/client'
import { useAuthStore } from '@/store/useAuthStore'
import type { Diet } from '@/types/api'

const dietOptions: ReadonlyArray<{ value: Diet; label: string }> = [
  { value: 'veg', label: 'Veg' },
  { value: 'jain', label: 'Jain' },
  { value: 'eggetarian', label: 'Eggetarian' },
  { value: 'nonveg', label: 'Non-veg' },
]

export default function StudentProfilePage() {
  const router = useRouter()
  const queryClient = useQueryClient()
  const storeEmail = useAuthStore((state) => state.email)
  const clearSession = useAuthStore((state) => state.clearSession)
  const [diet, setDiet] = useState<Diet>('veg')
  const [allergensText, setAllergensText] = useState('')
  const [budget, setBudget] = useState(1000)
  const [savedMessage, setSavedMessage] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)

  const profileQuery = useQuery({
    queryKey: profileQueryKeys.current,
    queryFn: profileApi.get,
  })
  const meQuery = useQuery({
    queryKey: ['auth', 'me'],
    queryFn: authApi.me,
    enabled: !storeEmail,
    retry: false,
  })
  const ordersQuery = useQuery({
    queryKey: orderQueryKeys.list(),
    queryFn: () => ordersApi.list(),
  })

  const profile = profileQuery.data
  const email = storeEmail ?? meQuery.data?.email ?? null

  useEffect(() => {
    if (!profile) return
    setDiet(profile.diet)
    setAllergensText(profile.allergens.join(', '))
    setBudget(profile.defaultBudget)
  }, [profile])

  const updateMutation = useMutation({
    mutationFn: () => {
      if (!profile) throw new Error('Profile not loaded')
      return profileApi.update({
        city: profile.city,
        address: profile.address,
        lat: profile.lat,
        lng: profile.lng,
        diet,
        allergens: allergensText
          .split(',')
          .map((value) => value.trim())
          .filter(Boolean),
        default_budget: budget,
      })
    },
    onSuccess: (updated) => {
      queryClient.setQueryData(profileQueryKeys.current, updated)
      void queryClient.invalidateQueries({ queryKey: cartQueryKeys.all })
      setFormError(null)
      setSavedMessage('Profile updated.')
    },
    onError: () => {
      setSavedMessage(null)
      setFormError('Could not save your profile. Check the budget and allergen values.')
    },
  })

  const signOut = async () => {
    await authApi.logout().catch(() => undefined)
    clearSession()
    queryClient.clear()
    router.replace('/login')
  }

  const submitProfile = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setSavedMessage(null)
    if (!Number.isFinite(budget) || budget <= 0) {
      setFormError('Enter a budget greater than zero.')
      return
    }
    setFormError(null)
    updateMutation.mutate()
  }

  const recentOrders = (ordersQuery.data?.orders ?? []).slice(0, 3)
  const name = email ? email.split('@')[0] : 'there'

  return (
    <div className="-mx-4 -mt-3 space-y-4 pb-2">
      <header className="relative overflow-hidden rounded-b-[28px] bg-gradient-to-br from-[#FFEFE6] via-swiggy-orange-soft to-[#FFF7F1] px-5 pb-5 pt-5">
        <div
          aria-hidden="true"
          className="absolute -right-8 -top-10 size-32 rounded-full bg-[#FF5200]/10 blur-2xl"
        />
        <div className="relative">
          <p className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-swiggy-orange">
            Your Twiggy
          </p>
          <div className="mt-3 flex items-center gap-3">
            <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-[#FF5200] to-[#FF8A3D] text-lg font-extrabold text-white shadow-[0_8px_20px_rgba(255,82,0,0.25)]">
              {(name.charAt(0) || 'T').toUpperCase()}
            </span>
            <div className="min-w-0">
              <h1 className="truncate text-xl font-extrabold tracking-tight text-swiggy-ink">
                Hey, {name}!
              </h1>
              <p className="mt-0.5 truncate text-sm text-swiggy-muted">
                {email ?? 'Signed in with your Twiggy account'}
              </p>
            </div>
          </div>
          <div className="mt-4 flex items-center gap-2 rounded-2xl border border-white/80 bg-white/85 px-3 py-2.5 shadow-[0_4px_14px_rgba(80,48,38,0.05)]">
            <MapPin aria-hidden="true" className="size-4 shrink-0 text-swiggy-orange" />
            <span className="text-xs font-semibold text-swiggy-ink">
              {profile
                ? `${profile.address}, ${profile.city}`
                : 'Delivery address is loaded from your profile.'}
            </span>
          </div>
        </div>
      </header>

      <section aria-label="Quick links" className="px-4">
        <div className="grid grid-cols-4 gap-2">
          {[
            { label: 'My orders', href: '/student/orders', icon: ReceiptText },
            { label: 'Cart', href: '/student/cart', icon: ShoppingBag },
            { label: 'Explore food', href: '/student/home', icon: UtensilsCrossed },
          ].map((item) => {
            const Icon = item.icon
            return (
              <Link
                className="flex min-h-[82px] min-w-0 flex-col items-center justify-center gap-1.5 rounded-2xl border border-swiggy-border bg-white px-1.5 py-2.5 text-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-swiggy-orange"
                href={item.href}
                key={item.label}
              >
                <span className="grid size-9 place-items-center rounded-xl bg-swiggy-canvas text-swiggy-orange">
                  <Icon aria-hidden="true" className="size-4" />
                </span>
                <span className="text-[10px] font-bold leading-tight text-swiggy-ink">
                  {item.label}
                </span>
              </Link>
            )
          })}
          <button
            className="flex min-h-[82px] min-w-0 flex-col items-center justify-center gap-1.5 rounded-2xl border border-swiggy-border bg-white px-1.5 py-2.5 text-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-swiggy-orange"
            onClick={() => window.dispatchEvent(new CustomEvent('twiggy:open-genie'))}
            type="button"
          >
            <span className="grid size-9 place-items-center rounded-xl bg-swiggy-canvas text-swiggy-orange">
              <Sparkles aria-hidden="true" className="size-4" />
            </span>
            <span className="text-[10px] font-bold leading-tight text-swiggy-ink">
              Ask Genie
            </span>
          </button>
        </div>
      </section>

      <section aria-label="Diet, allergens and budget" className="space-y-2 px-4">
        <h2 className="text-sm font-extrabold text-swiggy-ink">Diet, allergens &amp; budget</h2>
        <form
          className="space-y-3 rounded-2xl border border-swiggy-border bg-white p-4"
          onSubmit={submitProfile}
        >
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-swiggy-ink">
                <Salad aria-hidden="true" className="size-3.5 text-swiggy-orange" />
                Diet
              </span>
              <select
                className="mt-1.5 w-full rounded-xl border border-swiggy-border bg-white px-3 py-2 text-sm text-swiggy-ink outline-none focus:border-swiggy-orange"
                onChange={(event) => setDiet(event.target.value as Diet)}
                value={diet}
              >
                {dietOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-swiggy-ink">
                <Wallet aria-hidden="true" className="size-3.5 text-swiggy-orange" />
                Default budget (₹)
              </span>
              <input
                className="mt-1.5 w-full rounded-xl border border-swiggy-border bg-white px-3 py-2 text-sm text-swiggy-ink outline-none focus:border-swiggy-orange"
                min={1}
                onChange={(event) => setBudget(Number(event.target.value))}
                type="number"
                value={budget}
              />
            </label>
          </div>
          <label className="block">
            <span className="text-xs font-semibold text-swiggy-ink">
              Allergens <span className="font-normal text-swiggy-muted">· comma separated</span>
            </span>
            <input
              className="mt-1.5 w-full rounded-xl border border-swiggy-border bg-white px-3 py-2 text-sm text-swiggy-ink outline-none focus:border-swiggy-orange"
              onChange={(event) => setAllergensText(event.target.value)}
              placeholder="dairy, peanut"
              value={allergensText}
            />
          </label>
          <p className="text-[11px] leading-5 text-swiggy-muted">
            Genie checks every dish against these. A single cart holds one restaurant; changing
            your cart voids an open preview.
          </p>
          {formError ? (
            <p className="text-xs text-red-700" role="alert">
              {formError}
            </p>
          ) : null}
          {savedMessage ? (
            <p className="text-xs font-semibold text-emerald-700" role="status">
              {savedMessage}
            </p>
          ) : null}
          <button
            className="min-h-10 w-full rounded-xl bg-swiggy-orange px-4 py-2.5 text-sm font-extrabold text-white disabled:opacity-50"
            disabled={updateMutation.isPending || !profile}
            type="submit"
          >
            {updateMutation.isPending ? 'Saving…' : 'Save profile'}
          </button>
        </form>
      </section>

      <section aria-label="Account" className="space-y-2 px-4">
        <h2 className="text-sm font-extrabold text-swiggy-ink">Account</h2>
        <div className="overflow-hidden rounded-2xl border border-swiggy-border bg-white">
          <div className="flex min-h-11 items-center gap-3 border-b border-swiggy-border px-4 py-2.5">
            <MapPin aria-hidden="true" className="size-4 shrink-0 text-swiggy-muted" />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium text-swiggy-ink">
                Saved address
              </span>
              <span className="mt-0.5 block truncate text-[10px] leading-4 text-swiggy-muted">
                {profile ? `${profile.address}, ${profile.city}` : 'Loading address…'}
              </span>
            </span>
          </div>
          <div className="flex min-h-11 items-center gap-3 border-b border-swiggy-border px-4 py-2.5">
            <Bell aria-hidden="true" className="size-4 shrink-0 text-swiggy-muted" />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium text-swiggy-ink">
                Order updates
              </span>
              <span className="mt-0.5 block truncate text-[10px] leading-4 text-swiggy-muted">
                Track status live on order details.
              </span>
            </span>
          </div>
          <div className="flex min-h-11 items-center gap-3 border-b border-swiggy-border px-4 py-2.5">
            <ShieldCheck aria-hidden="true" className="size-4 shrink-0 text-swiggy-muted" />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium text-swiggy-ink">
                Account security
              </span>
              <span className="mt-0.5 block truncate text-[10px] leading-4 text-swiggy-muted">
                Protected by your Twiggy session cookie.
              </span>
            </span>
          </div>
          <Link
            className="flex min-h-11 items-center gap-3 border-b border-swiggy-border px-4 py-2.5 focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-swiggy-orange"
            href="/break"
          >
            <ShieldAlert aria-hidden="true" className="size-4 shrink-0 text-swiggy-orange" />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium text-swiggy-ink">
                Break Genie
              </span>
              <span className="mt-0.5 block truncate text-[10px] leading-4 text-swiggy-muted">
                Run one-click attacks and see the server&apos;s actual refusal codes.
              </span>
            </span>
            <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-swiggy-muted" />
          </Link>
          <button
            className="flex min-h-11 w-full items-center gap-3 px-4 py-2.5 text-left text-sm font-semibold text-red-700 focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-swiggy-orange"
            onClick={() => void signOut()}
            type="button"
          >
            <LogOut aria-hidden="true" className="size-4 shrink-0" />
            Sign out
            <ChevronRight aria-hidden="true" className="ml-auto size-4" />
          </button>
        </div>
      </section>

      <section aria-labelledby="past-orders-heading" className="space-y-3 px-4">
        <div className="flex items-center justify-between gap-3">
          <h2
            className="text-lg font-extrabold text-swiggy-ink"
            id="past-orders-heading"
          >
            Past orders
          </h2>
          <span className="text-xs font-medium text-swiggy-muted">Your individual history</span>
        </div>
        {ordersQuery.isLoading ? (
          <div
            aria-label="Loading past orders"
            className="h-20 animate-pulse rounded-2xl bg-swiggy-canvas"
            role="status"
          />
        ) : ordersQuery.isError ? (
          <ErrorState message="Past orders could not be loaded." />
        ) : recentOrders.length ? (
          <div className="rounded-2xl border border-swiggy-border bg-white p-4">
            <p className="text-sm font-bold text-swiggy-ink">
              {recentOrders.length} recent {recentOrders.length === 1 ? 'order' : 'orders'}
            </p>
            <p className="mt-1 text-xs text-swiggy-muted">
              Latest status: {recentOrders[0].status.replaceAll('_', ' ')}
            </p>
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-swiggy-border bg-white px-4 py-6 text-center">
            <span className="mx-auto grid size-11 place-items-center rounded-full bg-swiggy-orange-soft text-swiggy-orange">
              <ReceiptText aria-hidden="true" className="size-5" />
            </span>
            <p className="mt-3 text-sm font-bold text-swiggy-ink">No past orders yet</p>
            <p className="mt-1 text-xs text-swiggy-muted">
              Your Twiggy orders will show up here.
            </p>
          </div>
        )}
        <Link
          className="inline-flex min-h-10 items-center gap-2 rounded-full border border-swiggy-orange px-4 text-xs font-extrabold tracking-wide text-swiggy-orange focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-swiggy-orange"
          href="/student/orders"
        >
          BROWSE PAST ORDERS
          <ChevronRight aria-hidden="true" className="size-3.5" />
        </Link>
      </section>

      <footer className="px-4 pb-2 text-center text-[10px] text-swiggy-muted">
        Twiggy Genie · Student app · Version 1.0.0
      </footer>
    </div>
  )
}
