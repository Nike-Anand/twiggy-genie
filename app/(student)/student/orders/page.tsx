'use client'

import Link from 'next/link'
import { ArrowRight, ChevronRight, UtensilsCrossed } from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { ErrorState } from '@/components/common/ErrorState'
import { LoadingState } from '@/components/common/LoadingState'
import { orderQueryKeys, ordersApi } from '@/services/api/client'

const currency = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
})

export default function StudentOrdersPage() {
  const ordersQuery = useQuery({
    queryKey: orderQueryKeys.list(),
    queryFn: () => ordersApi.list(),
    refetchInterval: 15_000,
  })

  if (ordersQuery.isLoading) return <LoadingState label="Loading your orders..." />
  if (ordersQuery.isError) {
    return (
      <div className="space-y-4">
        <ErrorState message="We couldn't load your orders. Please try again." />
        <button
          className="min-h-10 rounded-xl border border-[#E8DAD5] bg-white px-4 py-2 text-sm font-bold text-[#30231F]"
          onClick={() => void ordersQuery.refetch()}
          type="button"
        >
          Try again
        </button>
      </div>
    )
  }

  const orders = ordersQuery.data?.orders ?? []

  return (
    <div className="space-y-5 pb-[calc(100px+env(safe-area-inset-bottom))] pt-4">
      <section>
        <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#FE5300]">
          Twiggy
        </p>
        <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-[#110500]">My orders</h1>
        <p className="mt-2 text-sm text-[#635B56]">
          Every order was checked against your diet, allergens, budget, ETA and opening hours.
        </p>
      </section>
      {orders.length === 0 ? (
        <section className="rounded-2xl border border-[#F2D1C4] bg-gradient-to-br from-[#FFF7F2] to-white p-6 text-center shadow-[0_3px_12px_rgba(80,48,38,0.05)]">
          <div className="mx-auto grid size-14 place-items-center rounded-full bg-[#FFF1E9]">
            <UtensilsCrossed aria-hidden="true" className="size-6 text-[#FE5300]" />
          </div>
          <h2 className="mt-4 text-lg font-extrabold text-[#110500]">No orders yet</h2>
          <p className="mt-2 text-sm text-[#635B56]">
            Browse restaurants or ask Genie for something that fits your diet.
          </p>
          <Link
            className="mt-5 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#FE5300] px-5 py-3 text-sm font-extrabold text-white transition hover:bg-[#e94c00] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FE5300]"
            href="/student/home"
          >
            Find something to eat
            <ArrowRight aria-hidden="true" className="size-4" />
          </Link>
        </section>
      ) : (
        <div className="space-y-3">
          {orders.map((order) => {
            const itemCount = order.items.reduce((count, item) => count + item.qty, 0)
            return (
              <Link
                className="block rounded-2xl border border-[#F2D1C4] bg-gradient-to-br from-[#FFF7F2] to-white p-4 shadow-[0_3px_12px_rgba(80,48,38,0.05)] transition hover:border-[#FE5300]/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FE5300]"
                href={`/student/orders/${order.id}`}
                key={order.id}
              >
                <div className="flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h2 className="truncate font-extrabold text-[#110500]">
                          {order.items[0]?.name ?? 'Twiggy order'}
                          {order.items.length > 1 ? ` +${order.items.length - 1} more` : ''}
                        </h2>
                        <h3 className="mt-0.5 text-[10px] font-semibold text-[#635B56]">
                          Order #{order.id.slice(0, 8)}
                        </h3>
                      </div>
                      <span
                        className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-bold ${
                          order.status === 'CANCELLED'
                            ? 'bg-[#F3F0ED] text-[#635B56]'
                            : order.status === 'DELIVERED'
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-[#FFF1E9] text-[#FE5300]'
                        }`}
                      >
                        {order.status.replaceAll('_', ' ')}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-swiggy-muted">
                      <time dateTime={order.placed_at}>
                        {new Date(order.placed_at).toLocaleString()}
                      </time>
                      {' · '}
                      {itemCount} {itemCount === 1 ? 'item' : 'items'}
                    </p>
                  </div>
                  <ChevronRight
                    aria-hidden="true"
                    className="mt-2 size-5 shrink-0 text-[#81736D]"
                  />
                </div>
                <div className="mt-4 flex items-center justify-between gap-2 border-t border-[#F2D1C4] pt-3 text-sm">
                  <span className="text-xs font-medium text-[#635B56]">Total</span>
                  <span className="font-extrabold text-[#110500]">
                    {currency.format(order.total)}
                  </span>
                </div>
              </Link>
            )
          })}
        </div>
      )}
    </div>
  )
}
