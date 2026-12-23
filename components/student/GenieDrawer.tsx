'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { usePathname, useRouter } from 'next/navigation'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  CheckCircle2,
  ReceiptText,
  Send,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  X,
} from 'lucide-react'
import {
  ApiError,
  cartApi,
  cartQueryKeys,
  genieApi,
  orderQueryKeys,
  profileApi,
  profileQueryKeys,
} from '@/services/api/client'
import type {
  OrderView,
  PendingCheckout,
  ToolTraceEntry,
} from '@/types/api'

interface ChatMessage {
  role: 'user' | 'assistant'
  content: string
  traces?: ToolTraceEntry[]
}

const currency = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
})

const quickPrompts = [
  'Find me veg South Indian under ₹300',
  'Something spicy under ₹250',
  'Show me my cart',
]

export function GenieDrawer() {
  const router = useRouter()
  const pathname = usePathname()
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  const [sessionId, setSessionId] = useState<string | undefined>()
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState<PendingCheckout | null>(null)
  const [highValueAck, setHighValueAck] = useState(false)
  const [order, setOrder] = useState<OrderView | null>(null)
  const [queuedPrompt, setQueuedPrompt] = useState<string | null>(null)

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

  useEffect(() => {
    const openHandler = () => setOpen(true)
    const checkoutHandler = () => {
      setOpen(true)
      setQueuedPrompt('Preview my order and show the safety receipt.')
    }
    window.addEventListener('twiggy:open-genie', openHandler)
    window.addEventListener('twiggy:genie-checkout', checkoutHandler)
    return () => {
      window.removeEventListener('twiggy:open-genie', openHandler)
      window.removeEventListener('twiggy:genie-checkout', checkoutHandler)
    }
  }, [])

  useEffect(() => {
    if (!open) return
    const keyHandler = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('keydown', keyHandler)
    return () => document.removeEventListener('keydown', keyHandler)
  }, [open])

  useEffect(() => {
    if (open && queuedPrompt && !loading) {
      const prompt = queuedPrompt
      setQueuedPrompt(null)
      void sendMessage(prompt)
    }
  })

  const refreshAfterCartChange = async () => {
    await queryClient.invalidateQueries({ queryKey: cartQueryKeys.all })
  }

  async function sendMessage(textToSend?: string) {
    const text = (textToSend ?? input).trim()
    if (!text || loading) return
    setError(null)
    const nextMessages: ChatMessage[] = [...messages, { role: 'user', content: text }]
    setMessages(nextMessages)
    if (!textToSend) setInput('')
    setLoading(true)

    try {
      const data = await genieApi.chat({
        session_id: sessionId,
        messages: nextMessages.map((message) => ({
          role: message.role,
          content: message.content,
        })),
      })
      setSessionId(data.session_id)
      setMessages([
        ...nextMessages,
        { role: 'assistant', content: data.text, traces: data.traces },
      ])
      setPending(data.pending_checkout ?? null)
      setHighValueAck(false)
      if (data.order) {
        setOrder(data.order)
        await queryClient.invalidateQueries({ queryKey: orderQueryKeys.all })
      }
      await refreshAfterCartChange()
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        router.replace('/login')
        return
      }
      if (err instanceof ApiError && err.status >= 500) {
        setError(
          'Genie is unavailable right now — no LLM provider is configured on the server.',
        )
        return
      }
      setError(err instanceof Error ? err.message : 'Something went wrong')
    } finally {
      setLoading(false)
    }
  }

  async function handleConfirm(action: 'confirm' | 'cancel') {
    if (!sessionId || loading) return
    setLoading(true)
    setError(null)
    try {
      const data = await genieApi.confirm({
        session_id: sessionId,
        action,
        acknowledge_high_value: highValueAck,
      })
      setPending(null)
      setHighValueAck(false)
      if (data.order) {
        setOrder(data.order)
        setMessages((previous) => [
          ...previous,
          {
            role: 'assistant',
            content: `Order placed! Status: ${data.order?.status}.`,
          },
        ])
        await queryClient.invalidateQueries({ queryKey: orderQueryKeys.all })
      }
      await refreshAfterCartChange()
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 401) {
          router.replace('/login')
          return
        }
        const body = err.body as {
          expired?: boolean
          pending_checkout?: PendingCheckout
        }
        if (body.expired && body.pending_checkout) {
          setPending(body.pending_checkout)
          setError('Preview expired; a fresh preview is shown.')
        } else {
          setError(err.message)
        }
      } else {
        setError(err instanceof Error ? err.message : 'Confirmation failed')
      }
    } finally {
      setLoading(false)
    }
  }

  const totalItems = cart?.items.reduce((total, item) => total + item.qty, 0) ?? 0
  const allergenTags = Array.from(
    new Set([...(profile?.allergens ?? []), ...(cart?.extra_allergens ?? [])]),
  )
  const showFab =
    pathname !== '/student/cart' &&
    pathname !== '/student/profile' &&
    !pathname.startsWith('/student/orders/')

  return (
    <>
      {!open && showFab ? (
        <button
          aria-label="Open Twiggy Genie"
          className="fixed bottom-[calc(86px+env(safe-area-inset-bottom))] z-40 inline-flex items-center gap-1.5 rounded-full bg-swiggy-orange px-4 py-3 text-xs font-extrabold text-white shadow-fab focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-swiggy-orange"
          onClick={() => setOpen(true)}
          style={{ right: 'max(16px, calc(50vw - 199px))' }}
          type="button"
        >
          <Sparkles aria-hidden="true" className="size-4" />
          GENIE
        </button>
      ) : null}

      {open ? (
        <div className="fixed inset-0 z-[70] flex items-end justify-center">
          <button
            aria-label="Close Genie"
            className="absolute inset-0 bg-black/45"
            onClick={() => setOpen(false)}
            type="button"
          />
          <section
            aria-label="Twiggy Genie"
            aria-modal="true"
            className="relative z-10 flex h-[88dvh] w-full max-w-[430px] flex-col rounded-t-[24px] bg-white shadow-2xl"
            role="dialog"
          >
            <header className="flex items-center justify-between gap-3 border-b border-swiggy-border px-4 pb-3 pt-4">
              <div className="flex min-w-0 items-center gap-2.5">
                <Image
                  alt=""
                  className="size-9 shrink-0 object-contain"
                  height={36}
                  src="/images/logo.png"
                  unoptimized
                  width={36}
                />
                <div className="min-w-0">
                  <h2 className="text-base font-extrabold text-swiggy-ink">Twiggy Genie</h2>
                  <p className="text-[11px] text-swiggy-muted">
                    AI food-ordering assistant · every order shows its receipt
                  </p>
                </div>
              </div>
              <button
                aria-label="Close Genie"
                className="grid size-9 shrink-0 place-items-center rounded-full border border-swiggy-border bg-white text-swiggy-ink"
                onClick={() => setOpen(false)}
                type="button"
              >
                <X aria-hidden="true" className="size-4" />
              </button>
            </header>

            <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
              <section className="rounded-2xl border border-[#F2D1C4] bg-[#FFF9F5] p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide text-[#E9470B]">
                    <ShoppingBag aria-hidden="true" className="size-3.5" />
                    Your cart
                  </h3>
                  {totalItems > 0 ? (
                    <Link
                      className="text-[11px] font-bold text-[#FE5300] underline"
                      href="/student/cart"
                      onClick={() => setOpen(false)}
                    >
                      Open cart
                    </Link>
                  ) : null}
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {profile ? (
                    <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                      {profile.diet}
                    </span>
                  ) : null}
                  {allergenTags.map((allergen) => (
                    <span
                      className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700"
                      key={allergen}
                    >
                      no {allergen}
                    </span>
                  ))}
                </div>
                {!cart || cart.items.length === 0 ? (
                  <p className="mt-2 text-xs text-swiggy-muted">
                    Cart is empty. Ask Genie for dishes or add items from a restaurant menu.
                  </p>
                ) : (
                  <div className="mt-2 space-y-1.5 text-xs">
                    <p className="font-bold text-[#30231F]">{cart.restaurant_name}</p>
                    {cart.items.map((item) => (
                      <div className="flex justify-between gap-2" key={item.dish_id}>
                        <span className="min-w-0 truncate text-[#30231F]">
                          {item.qty}× {item.name}
                        </span>
                        <span className="shrink-0 font-semibold text-[#30231F]">
                          {currency.format(item.subtotal)}
                        </span>
                      </div>
                    ))}
                    <div className="flex justify-between gap-2 border-t border-[#F2D1C4] pt-1.5 font-extrabold text-[#110500]">
                      <span>
                        Total{cart.eta_minutes ? ` · ETA ${cart.eta_minutes} min` : ''}
                      </span>
                      <span>{currency.format(cart.total)}</span>
                    </div>
                  </div>
                )}
              </section>

              {messages.length === 0 ? (
                <div className="space-y-2">
                  <p className="text-center text-xs text-swiggy-muted">
                    Ask Genie for dishes, e.g. &ldquo;Find me veg South Indian under ₹300&rdquo;.
                  </p>
                  <div className="flex flex-wrap justify-center gap-2">
                    {quickPrompts.map((prompt) => (
                      <button
                        className="rounded-full border border-swiggy-border bg-white px-3 py-1.5 text-[11px] font-semibold text-[#30231F]"
                        disabled={loading}
                        key={prompt}
                        onClick={() => void sendMessage(prompt)}
                        type="button"
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}

              {messages.map((message, index) => (
                <div
                  className={`flex flex-col ${
                    message.role === 'user' ? 'items-end' : 'items-start'
                  }`}
                  key={index}
                >
                  <div
                    className={`max-w-[88%] whitespace-pre-wrap rounded-2xl px-3.5 py-2.5 text-sm ${
                      message.role === 'user'
                        ? 'bg-swiggy-orange text-white'
                        : 'bg-swiggy-canvas text-swiggy-ink'
                    }`}
                  >
                    {message.content}
                  </div>
                  {message.traces && message.traces.length > 0 ? (
                    <details className="mt-1 max-w-[88%] text-[11px] text-swiggy-muted">
                      <summary className="cursor-pointer font-semibold">
                        Tool trace ({message.traces.length})
                      </summary>
                      <ul className="mt-1 space-y-1 rounded-lg border border-swiggy-border bg-white p-2">
                        {message.traces.map((trace, traceIndex) => (
                          <li key={traceIndex}>
                            <span className="font-mono font-semibold">{trace.tool}</span> →{' '}
                            {trace.resultCode} ({trace.durationMs}ms)
                          </li>
                        ))}
                      </ul>
                    </details>
                  ) : null}
                </div>
              ))}

              {loading ? (
                <div className="flex items-center gap-2 text-xs text-swiggy-muted">
                  <span className="size-3.5 animate-spin rounded-full border-2 border-swiggy-border border-t-swiggy-orange" />
                  Genie is working...
                </div>
              ) : null}

              {pending ? (
                <section className="space-y-3 rounded-2xl border border-[#FFC8B0] bg-[#FFF7F2] p-4">
                  <h3 className="text-sm font-extrabold text-[#110500]">Confirm order</h3>
                  <div className="space-y-2 rounded-xl border border-[#F2D1C4] bg-white p-3 text-xs text-[#30231F]">
                    <p className="flex items-center gap-1.5 font-bold text-[#110500]">
                      <ShieldCheck
                        aria-hidden="true"
                        className="size-4 text-[#1BA672]"
                      />
                      Safety receipt
                    </p>
                    <p>
                      Diet check: <span className="font-semibold">{pending.preview.safety_receipt.diet}</span>
                    </p>
                    {pending.preview.safety_receipt.allergen_checks.length > 0 ? (
                      <p>
                        Allergens:{' '}
                        <span className="font-semibold">
                          {pending.preview.safety_receipt.allergen_checks.join(', ')}
                        </span>
                      </p>
                    ) : (
                      <p>Allergens: no listed allergens on this order</p>
                    )}
                    <p className="flex items-center gap-1 text-[11px] text-swiggy-muted">
                      <CheckCircle2
                        aria-hidden="true"
                        className="size-3.5 text-[#1BA672]"
                      />
                      Checks passed. The receipt reports what the data says and cannot promise
                      a kitchen has no cross-contamination.
                    </p>
                  </div>
                  <div className="space-y-1.5 text-xs">
                    {pending.preview.items.map((item) => (
                      <div className="flex justify-between gap-2" key={item.dish_id}>
                        <span className="min-w-0 truncate text-[#30231F]">
                          {item.qty}× {item.name}
                        </span>
                        <span className="shrink-0 font-semibold">
                          {currency.format(item.subtotal)}
                        </span>
                      </div>
                    ))}
                    <div className="flex justify-between gap-2 border-t border-[#F2D1C4] pt-2 text-sm font-extrabold text-[#110500]">
                      <span>
                        Total · ETA {pending.preview.eta_minutes} min
                      </span>
                      <span>{currency.format(pending.total)}</span>
                    </div>
                    <p className="text-[11px] text-swiggy-muted">
                      Confirmation expires at{' '}
                      {new Date(pending.expires_at).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                      . A changed cart voids this confirmation.
                    </p>
                  </div>
                  {pending.needs_high_value_ack ? (
                    <label className="flex items-start gap-2 text-xs text-[#30231F]">
                      <input
                        checked={highValueAck}
                        className="mt-0.5"
                        onChange={(event) => setHighValueAck(event.target.checked)}
                        type="checkbox"
                      />
                      <span>I acknowledge this high-value order (over ₹2,000).</span>
                    </label>
                  ) : null}
                  <div className="flex gap-2">
                    <button
                      className="min-h-10 flex-1 rounded-xl bg-swiggy-orange px-3 py-2 text-xs font-extrabold text-white disabled:opacity-50"
                      disabled={loading || (pending.needs_high_value_ack && !highValueAck)}
                      onClick={() => void handleConfirm('confirm')}
                      type="button"
                    >
                      {loading ? 'Placing...' : 'Confirm order'}
                    </button>
                    <button
                      className="min-h-10 rounded-xl border border-[#F2D1C4] bg-white px-3 py-2 text-xs font-bold text-[#30231F] disabled:opacity-50"
                      disabled={loading}
                      onClick={() => void handleConfirm('cancel')}
                      type="button"
                    >
                      Cancel
                    </button>
                  </div>
                </section>
              ) : null}

              {order ? (
                <section className="space-y-1 rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4">
                  <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-emerald-800">
                    <ReceiptText aria-hidden="true" className="size-4" />
                    Order placed
                  </h3>
                  <p className="font-mono text-[11px] text-emerald-900">{order.id}</p>
                  <p className="text-sm font-semibold text-emerald-800">Status: {order.status}</p>
                  <Link
                    className="text-xs font-bold text-emerald-800 underline"
                    href={`/student/orders/${order.id}`}
                    onClick={() => setOpen(false)}
                  >
                    Track this order
                  </Link>
                </section>
              ) : null}
            </div>

            {error ? (
              <div className="mx-4 mb-2 flex items-center justify-between gap-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
                <span>{error}</span>
                <button
                  className="font-semibold underline"
                  onClick={() => setError(null)}
                  type="button"
                >
                  Dismiss
                </button>
              </div>
            ) : null}

            <form
              className="flex gap-2 border-t border-swiggy-border px-4 pb-[max(12px,env(safe-area-inset-bottom))] pt-3"
              onSubmit={(event) => {
                event.preventDefault()
                void sendMessage()
              }}
            >
              <input
                className="min-w-0 flex-1 rounded-xl border border-swiggy-border px-3 py-2.5 text-sm text-swiggy-ink outline-none focus:border-swiggy-orange"
                onChange={(event) => setInput(event.target.value)}
                placeholder="Message Genie..."
                value={input}
              />
              <button
                aria-label="Send message"
                className="inline-flex items-center justify-center rounded-xl bg-swiggy-orange px-4 py-2.5 text-sm font-extrabold text-white disabled:opacity-50"
                disabled={loading || !input.trim()}
                type="submit"
              >
                <Send aria-hidden="true" className="size-4" />
              </button>
            </form>
          </section>
        </div>
      ) : null}
    </>
  )
}
