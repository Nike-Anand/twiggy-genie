'use client'

import Link from 'next/link'
import { ArrowRight } from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { cartApi, cartQueryKeys } from '@/services/api/client'

const currency = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
})

export function FloatingCartBar() {
  const cartQuery = useQuery({
    queryKey: cartQueryKeys.all,
    queryFn: cartApi.get,
  })
  const cart = cartQuery.data

  if (!cart || cart.items.length === 0) return null

  const totalItems = cart.items.reduce((total, line) => total + line.qty, 0)

  return (
    <aside
      aria-label="Shopping cart"
      className="fixed bottom-[calc(78px+env(safe-area-inset-bottom))] left-1/2 z-50 w-[calc(100%-32px)] max-w-[398px] -translate-x-1/2 rounded-2xl border border-swiggy-border bg-white p-3 shadow-floating-cart"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-sm font-extrabold text-swiggy-ink">
            {cart.restaurant_name ?? 'Your cart'}
          </p>
          <p className="mt-0.5 text-xs font-medium text-swiggy-muted">
            {totalItems} {totalItems === 1 ? 'item' : 'items'} · {currency.format(cart.total)}
          </p>
        </div>
        <Link
          className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-swiggy-orange px-4 py-3 text-sm font-extrabold text-white transition hover:bg-[#e64a00] active:bg-[#cc4200] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-swiggy-orange"
          href="/student/cart"
        >
          View cart
          <ArrowRight aria-hidden="true" className="size-4" />
        </Link>
      </div>
    </aside>
  )
}
