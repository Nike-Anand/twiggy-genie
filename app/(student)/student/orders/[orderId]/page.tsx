'use client'

import Link from 'next/link'
import { useState } from 'react'
import { useParams } from 'next/navigation'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, Circle, Loader2, XCircle } from 'lucide-react'
import { ErrorState } from '@/components/common/ErrorState'
import { LoadingState } from '@/components/common/LoadingState'
import { ApiError, orderQueryKeys, ordersApi } from '@/services/api/client'
import type { OrderStatus } from '@/types/api'

const currency = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
})

const statusLabels: Record<OrderStatus, string> = {
  PLACED: 'Order placed',
  ACCEPTED: 'Accepted by restaurant',
  PREPARING: 'Preparing your food',
  OUT_FOR_DELIVERY: 'Out for delivery',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
}

const stepDescriptions: Record<OrderStatus, string> = {
  PLACED: 'We sent your order to the kitchen',
  ACCEPTED: 'Kitchen accepted and queued it',
  PREPARING: 'Your food is being cooked fresh',
  OUT_FOR_DELIVERY: 'The rider picked up your order',
  DELIVERED: 'Enjoy your meal!',
  CANCELLED: '',
}

const trackingSteps: ReadonlyArray<{ status: OrderStatus; label: string }> = [
  { status: 'PLACED', label: 'Placed' },
  { status: 'ACCEPTED', label: 'Accepted' },
  { status: 'PREPARING', label: 'Preparing' },
  { status: 'OUT_FOR_DELIVERY', label: 'Out for delivery' },
  { status: 'DELIVERED', label: 'Delivered' },
]

export default function StudentOrderDetailPage() {
  const params = useParams<{ orderId: string }>()
  const orderId = params.orderId
  const queryClient = useQueryClient()
  const [confirmCancellation, setConfirmCancellation] = useState(false)
  const [actionMessage, setActionMessage] = useState<string | null>(null)

  const orderQuery = useQuery({
    queryKey: orderQueryKeys.detail(orderId),
    queryFn: () => ordersApi.get(orderId),
    enabled: Boolean(orderId),
    refetchInterval: (query) => {
      const status = query.state.data?.status
      if (!status || status === 'DELIVERED' || status === 'CANCELLED') return false
      return 5_000
    },
  })

  const cancellationMutation = useMutation({
    mutationFn: () => ordersApi.cancel(orderId),
    onSuccess: async (order) => {
      queryClient.setQueryData(orderQueryKeys.detail(orderId), order)
      await queryClient.invalidateQueries({ queryKey: orderQueryKeys.list() })
      setConfirmCancellation(false)
      setActionMessage('Your order is cancelled.')
    },
    onError: (error) => {
      setActionMessage(
        error instanceof ApiError
          ? error.message
          : 'The cancellation request could not be completed.',
      )
    },
  })

  if (orderQuery.isLoading) return <LoadingState label="Loading your order..." />
  if (orderQuery.isError || !orderQuery.data) {
    return (
      <div className="space-y-5">
        <Link className="text-sm font-semibold text-[#FE5300]" href="/student/orders">
          Back to my orders
        </Link>
        <ErrorState message="We couldn't find this order in your account." />
      </div>
    )
  }

  const order = orderQuery.data
  const isCancelled = order.status === 'CANCELLED'
  const currentStepIndex = trackingSteps.findIndex((step) => step.status === order.status)
  const canCancel = order.status === 'PLACED' || order.status === 'ACCEPTED'
  const totalItems = order.items.reduce((count, item) => count + item.qty, 0)

  return (
    <div className="space-y-4 pb-[calc(60px+env(safe-area-inset-bottom))] pt-4">
      <Link className="text-sm font-semibold text-[#FE5300]" href="/student/orders">
        Back to my orders
      </Link>

      <section
        aria-live="polite"
        className={`rounded-2xl p-4 ${
          isCancelled
            ? 'bg-[#F3F0ED] text-[#635B56]'
            : 'bg-[#FFF1E9] text-[#FE5300]'
        }`}
      >
        <p className="text-xs font-bold uppercase tracking-wide">Order status</p>
        <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-lg font-extrabold">{statusLabels[order.status]}</h1>
          <span className="rounded-full bg-white/70 px-2.5 py-1 text-[10px] font-bold">
            {order.status.replaceAll('_', ' ')}
          </span>
        </div>
        <p className="mt-2 text-xs">
          Order #{order.id.slice(0, 8)} ·{' '}
          <time dateTime={order.placed_at}>{new Date(order.placed_at).toLocaleString()}</time>
        </p>
      </section>

      <section
        aria-live="polite"
        className="rounded-2xl border border-[#F2D1C4] bg-white p-4 shadow-[0_3px_12px_rgba(80,48,38,0.05)]"
      >
        <h2 className="text-lg font-extrabold text-[#110500]">Order tracking</h2>
        {isCancelled ? (
          <div className="mt-3 flex items-start gap-2 rounded-xl bg-[#F3F0ED] p-3 text-sm text-[#635B56]">
            <XCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            <span>
              This order was cancelled
              {order.cancelled_at ? ` at ${new Date(order.cancelled_at).toLocaleString()}` : ''}.
            </span>
          </div>
        ) : (
          <ol className="mt-4">
            {trackingSteps.map((step, index) => {
              const isDone = index < currentStepIndex
              const isCurrent = index === currentStepIndex
              const isLast = index === trackingSteps.length - 1
              return (
                <li className="relative flex gap-3 pb-4 last:pb-0" key={step.status}>
                  {!isLast ? (
                    <span
                      aria-hidden="true"
                      className={`absolute left-[9px] top-6 h-[calc(100%-16px)] w-[2px] rounded-full ${
                        isDone ? 'bg-[#1BA672]/40' : 'bg-[#F0E4DE]'
                      }`}
                    />
                  ) : null}
                  <span className="relative z-10 mt-0.5 grid size-[20px] shrink-0 place-items-center">
                    {isDone ? (
                      <CheckCircle2
                        aria-hidden="true"
                        className="size-5 text-[#1BA672]"
                      />
                    ) : isCurrent ? (
                      <span className="grid size-5 place-items-center rounded-full bg-[#FFF0E7] ring-2 ring-[#FF5200]/20">
                        <Loader2
                          aria-hidden="true"
                          className="size-3.5 animate-spin text-[#FE5300]"
                        />
                      </span>
                    ) : (
                      <Circle aria-hidden="true" className="size-5 text-[#D9CEC9]" />
                    )}
                  </span>
                  <div className="min-w-0">
                    <p
                      className={`text-sm leading-5 ${
                        isDone
                          ? 'font-bold text-[#110500]'
                          : isCurrent
                            ? 'font-extrabold text-[#FE5300]'
                            : 'font-semibold text-[#81736D]'
                      }`}
                    >
                      {step.label}
                    </p>
                    <p
                      className={`mt-0.5 text-[11px] leading-4 ${
                        isDone || isCurrent ? 'text-[#8A7D77]' : 'text-[#B5A9A4]'
                      }`}
                    >
                      {stepDescriptions[step.status]}
                    </p>
                  </div>
                </li>
              )
            })}
          </ol>
        )}
        <p className="mt-3 text-[11px] leading-5 text-[#635B56]">
          Status is computed from the order time on each read; it refreshes every few seconds.
        </p>
      </section>

      <section className="rounded-2xl border border-[#F2D1C4] bg-white p-4 shadow-[0_3px_12px_rgba(80,48,38,0.05)]">
        <h2 className="text-lg font-extrabold text-[#110500]">
          Your items ({totalItems})
        </h2>
        <ul className="mt-3 divide-y divide-[#F2D1C4]">
          {order.items.map((item) => (
            <li className="flex items-start justify-between gap-3 py-4" key={item.dish_id}>
              <div className="min-w-0">
                <p className="font-bold text-[#110500]">{item.name}</p>
                <div className="mt-1 flex items-center gap-2 text-sm text-[#635B56]">
                  <span className="rounded-md bg-[#F3F0ED] px-2 py-0.5 text-xs font-bold text-[#110500]">
                    × {item.qty}
                  </span>
                  <span>{currency.format(item.price)} each</span>
                </div>
              </div>
              <p className="shrink-0 font-bold text-[#110500]">
                {currency.format(item.subtotal)}
              </p>
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-2xl border border-[#F2D1C4] bg-white p-4 shadow-[0_3px_12px_rgba(80,48,38,0.05)]">
        <h2 className="text-lg font-extrabold text-[#110500]">Bill summary</h2>
        <dl className="mt-3 space-y-2.5 border-t border-[#F2D1C4] pt-3 text-sm">
          <div className="flex justify-between gap-4">
            <dt className="text-[#635B56]">Items subtotal</dt>
            <dd className="font-medium text-[#110500]">{currency.format(order.total)}</dd>
          </div>
          <div className="flex justify-between gap-4 border-t border-[#F2D1C4] pt-3 text-base font-extrabold">
            <dt className="text-[#110500]">Total</dt>
            <dd className="text-[#110500]">{currency.format(order.total)}</dd>
          </div>
        </dl>
      </section>

      {actionMessage ? (
        <p className="rounded-xl border border-[#F2D1C4] bg-white p-3 text-sm text-[#30231F]" role="status">
          {actionMessage}
        </p>
      ) : null}

      {canCancel ? (
        <section className="rounded-2xl border border-[#F2D1C4] bg-white p-4 shadow-[0_3px_12px_rgba(80,48,38,0.05)]">
          {confirmCancellation ? (
            <div className="space-y-3">
              <p className="text-sm text-[#110500]">
                Cancel this order? Cancellation is only allowed in PLACED or ACCEPTED status.
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  className="min-h-11 rounded-xl bg-red-700 px-3 py-2 text-sm font-bold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700 disabled:cursor-not-allowed disabled:opacity-50"
                  disabled={cancellationMutation.isPending}
                  onClick={() => cancellationMutation.mutate()}
                  type="button"
                >
                  {cancellationMutation.isPending ? 'Cancelling…' : 'Confirm cancel'}
                </button>
                <button
                  className="min-h-11 rounded-xl border border-[#F2D1C4] px-3 py-2 text-sm font-semibold text-[#110500] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FE5300]"
                  onClick={() => setConfirmCancellation(false)}
                  type="button"
                >
                  Keep order
                </button>
              </div>
            </div>
          ) : (
            <button
              className="min-h-11 w-full rounded-xl border border-[#F2D1C4] bg-white px-4 py-2.5 text-sm font-bold text-[#635B56] transition hover:bg-[#FFF7F2] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FE5300] disabled:cursor-not-allowed disabled:opacity-50"
              disabled={cancellationMutation.isPending}
              onClick={() => {
                setActionMessage(null)
                setConfirmCancellation(true)
              }}
              type="button"
            >
              Cancel order
            </button>
          )}
        </section>
      ) : !isCancelled ? (
        <p className="text-sm text-[#635B56]">
          This order can no longer be cancelled because it has moved past ACCEPTED.
        </p>
      ) : null}
    </div>
  )
}
