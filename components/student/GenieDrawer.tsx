'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { usePathname, useRouter } from 'next/navigation'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ArrowRight,
  CheckCircle2,
  Clock3,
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
          className="fixed bottom-[calc(88px+env(safe-area-inset-bottom))] z-40 inline-flex items-center gap-2 rounded-full border border-white/25 bg-gradient-to-r from-[#FF5200] to-[#FF7A1A] px-4 py-3 text-xs font-extrabold tracking-wide text-white ring-1 ring-black/5 shadow-fab transition hover:brightness-105 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-swiggy-orange"
          onClick={() => setOpen(true)}
          style={{ right: 'max(16px, calc(50vw - 199px))' }}
          type="button"
        >
          <Sparkles aria-hidden="true" className="size-4" />
          Ask Genie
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
            className="relative z-10 flex h-[90dvh] w-full max-w-[430px] flex-col overflow-hidden rounded-t-[28px] bg-white shadow-2xl"
            role="dialog"
          >
            <div
              aria-hidden="true"
              className="absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-[#FFF4EC] to-transparent"
            />
            <header className="relative flex items-center justify-between gap-3 px-4 pb-3 pt-4">
              <div className="flex min-w-0 items-center gap-3">
                <div className="grid size-11 shrink-0 place-items-center rounded-2xl border border-[#FFD8C4] bg-white shadow-[0_4px_12px_rgba(255,82,0,0.12)]">
                  <Image
                    alt=""
                    className="size-8 object-contain"
                    height={32}
                    src="/images/logo.png"
                    unoptimized
                    width={32}
                  />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h2 className="text-base font-extrabold tracking-tight text-swiggy-ink">
                      Twiggy Genie
                    </h2>
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wide text-emerald-700">
                      <span aria-hidden="true" className="size-1.5 rounded-full bg-emerald-500" />
                      Online
                    </span>
                  </div>
                  <p className="mt-0.5 truncate text-[11px] text-swiggy-muted">
                    AI food assistant · receipts for every order
                  </p>
                </div>
              </div>
              <button
                aria-label="Close Genie"
                className="grid size-9 shrink-0 place-items-center rounded-full border border-swiggy-border bg-white text-swiggy-ink shadow-sm transition hover:bg-swiggy-canvas"
                onClick={() => setOpen(false)}
                type="button"
              >
                <X aria-hidden="true" className="size-4" />
              </button>
            </header>

            <div className="relative flex-1 space-y-4 overflow-y-auto px-4 pb-4 pt-1">
              <section className="rounded-2xl border border-[#FFE0D1] bg-gradient-to-br from-[#FFF8F4] to-white p-4 shadow-[0_4px_16px_rgba(255,82,0,0.05)]">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-[0.08em] text-[#D8430B]">
                    <span className="grid size-6 place-items-center rounded-lg bg-[#FFF0E8]">
                      <ShoppingBag aria-hidden="true" className="size-3.5" />
                    </span>
                    Your cart
                    <span className="rounded-full bg-[#FFEFE8] px-1.5 py-0.5 text-[9px] font-extrabold text-[#FF5200]">
                      {totalItems}
                    </span>
                  </h3>
                  {totalItems > 0 ? (
                    <Link
                      className="inline-flex items-center gap-1 rounded-full border border-[#FFD5C2] bg-white px-2.5 py-1 text-[10px] font-extrabold text-[#FE5300] transition hover:bg-[#FFF4ED]"
                      href="/student/cart"
                      onClick={() => setOpen(false)}
                    >
                      Edit cart
                      <ArrowRight aria-hidden="true" className="size-3" />
                    </Link>
                  ) : null}
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {profile ? (
                    <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 ring-1 ring-emerald-100">
                      {profile.diet}
                    </span>
                  ) : null}
                  {allergenTags.map((allergen) => (
                    <span
                      className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700 ring-1 ring-amber-100"
                      key={allergen}
                    >
                      no {allergen}
                    </span>
                  ))}
                </div>
                {!cart || cart.items.length === 0 ? (
                  <p className="mt-2.5 text-xs leading-5 text-swiggy-muted">
                    Cart is empty. Ask Genie for dishes or add items from a restaurant menu.
                  </p>
                ) : (
                  <div className="mt-3 space-y-2 text-xs">
                    <p className="font-extrabold text-[#2B1A12]">{cart.restaurant_name}</p>
                    {cart.items.map((item) => (
                      <div className="flex justify-between gap-2" key={item.dish_id}>
                        <span className="min-w-0 truncate text-[#4B3D37]">
                          <span className="mr-1 inline-block rounded bg-white px-1 py-0.5 text-[10px] font-extrabold text-[#FF5200] ring-1 ring-[#FFE0D1]">
                            {item.qty}×
                          </span>
                          {item.name}
                        </span>
                        <span className="shrink-0 font-bold text-[#2B1A12]">
                          {currency.format(item.subtotal)}
                        </span>
                      </div>
                    ))}
                    <div className="flex items-center justify-between gap-2 border-t border-dashed border-[#F2D1C4] pt-2 font-extrabold text-[#110500]">
                      <span className="inline-flex items-center gap-1 text-[11px] text-[#635B56]">
                        <Clock3 aria-hidden="true" className="size-3 text-[#FF5200]" />
                        {cart.eta_minutes ? `ETA ${cart.eta_minutes} min` : 'ETA unavailable'}
                      </span>
                      <span>{currency.format(cart.total)}</span>
                    </div>
                  </div>
                )}
              </section>

              {messages.length === 0 ? (
                <div className="space-y-3 py-2 text-center">
                  <div className="mx-auto grid size-14 place-items-center rounded-2xl bg-gradient-to-br from-[#FFF0E7] to-[#FFE3D3] text-[#FF5200] shadow-inner">
                    <Sparkles aria-hidden="true" className="size-6" />
                  </div>
                  <div>
                    <p className="text-sm font-extrabold text-swiggy-ink">
                      What are you craving?
                    </p>
                    <p className="mx-auto mt-1 max-w-[280px] text-[11px] leading-5 text-swiggy-muted">
                      Tell Genie your mood and budget. It searches, checks your diet and
                      allergens, and only places an order after you confirm.
                    </p>
                  </div>
                  <div className="space-y-2 text-left">
                    {quickPrompts.map((prompt) => (
                      <button
                        className="flex w-full items-center justify-between gap-3 rounded-xl border border-swiggy-border bg-white px-3.5 py-2.5 text-xs font-bold text-[#2A2D33] shadow-[0_2px_8px_rgba(2,6,12,0.03)] transition hover:border-[#FF5200]/35 hover:bg-[#FFF9F5] disabled:opacity-50"
                        disabled={loading}
                        key={prompt}
                        onClick={() => void sendMessage(prompt)}
                        type="button"
                      >
                        <span className="min-w-0 truncate">{prompt}</span>
                        <ArrowRight
                          aria-hidden="true"
                          className="size-3.5 shrink-0 text-[#FF5200]"
                        />
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}

              {messages.map((message, index) => (
                <div
                  className={`flex gap-2 ${
                    message.role === 'user' ? 'justify-end' : 'justify-start'
                  }`}
                  key={index}
                >
                  {message.role === 'assistant' ? (
                    <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-gradient-to-br from-[#FFF0E7] to-[#FFE1D0] text-[#FF5200] ring-1 ring-[#FFD8C6]">
                      <Sparkles aria-hidden="true" className="size-3.5" />
                    </span>
                  ) : null}
                  <div
                    className={`flex max-w-[86%] flex-col ${
                      message.role === 'user' ? 'items-end' : 'items-start'
                    }`}
                  >
                    <div
                      className={`whitespace-pre-wrap px-3.5 py-2.5 text-[13px] leading-5 ${
                        message.role === 'user'
                          ? 'rounded-2xl rounded-br-md bg-gradient-to-br from-[#FF5200] to-[#FF7A1A] text-white shadow-[0_4px_12px_rgba(255,82,0,0.18)]'
                          : 'rounded-2xl rounded-tl-md border border-swiggy-border bg-white text-swiggy-ink shadow-[0_3px_12px_rgba(2,6,12,0.04)]'
                      }`}
                    >
                      {message.content.split(/(\*\*[^*]+\*\*)/g).map((part, idx) =>
                        part.startsWith('**') && part.endsWith('**') ? (
                          <strong key={idx} className="font-semibold text-swiggy-ink">
                            {part.slice(2, -2)}
                          </strong>
                        ) : (
                          part
                        ),
                      )}
                    </div>
                    {message.traces && message.traces.length > 0 ? (
                      <details className="group mt-1.5 max-w-full text-[11px] text-swiggy-muted">
                        <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 rounded-full border border-swiggy-border bg-white px-2.5 py-1 font-bold text-[#4B4F57] transition hover:bg-swiggy-canvas [&::-webkit-details-marker]:hidden">
                          <ShieldCheck aria-hidden="true" className="size-3 text-[#1BA672]" />
                          How I checked · {message.traces.length}{' '}
                          {message.traces.length === 1 ? 'step' : 'steps'}
                        </summary>
                        <ul className="mt-1.5 space-y-1.5 rounded-xl border border-swiggy-border bg-[#FAFBFC] p-2.5">
                          {message.traces.map((trace, traceIndex) => {
                            const ok = trace.resultCode === 'OK'
                            return (
                              <li
                                className="flex items-center justify-between gap-2"
                                key={traceIndex}
                              >
                                <span className="min-w-0 truncate font-mono text-[10px] font-semibold text-[#30231F]">
                                  {trace.tool}
                                </span>
                                <span className="flex shrink-0 items-center gap-1.5">
                                  <span
                                    className={`rounded-full px-1.5 py-0.5 text-[9px] font-extrabold ${
                                      ok
                                        ? 'bg-emerald-50 text-emerald-700'
                                        : 'bg-red-50 text-red-700'
                                    }`}
                                  >
                                    {trace.resultCode}
                                  </span>
                                  <span className="text-[9px] tabular-nums text-swiggy-muted">
                                    {trace.durationMs}ms
                                  </span>
                                </span>
                              </li>
                            )
                          })}
                        </ul>
                      </details>
                    ) : null}
                  </div>
                </div>
              ))}

              {loading ? (
                <div className="flex items-center gap-2">
                  <span className="grid size-7 shrink-0 place-items-center rounded-full bg-gradient-to-br from-[#FFF0E7] to-[#FFE1D0] text-[#FF5200] ring-1 ring-[#FFD8C6]">
                    <Sparkles aria-hidden="true" className="size-3.5" />
                  </span>
                  <div className="inline-flex items-center gap-1 rounded-2xl rounded-tl-md border border-swiggy-border bg-white px-3.5 py-3 shadow-[0_3px_12px_rgba(2,6,12,0.04)]">
                    <span className="typing-dot size-1.5 rounded-full bg-[#FF5200]" />
                    <span className="typing-dot size-1.5 rounded-full bg-[#FF5200]" />
                    <span className="typing-dot size-1.5 rounded-full bg-[#FF5200]" />
                    <span className="ml-1 text-[11px] text-swiggy-muted">
                      Genie is checking…
                    </span>
                  </div>
                </div>
              ) : null}

              {pending ? (
                <section className="space-y-3 rounded-2xl border border-[#FFD0B8] bg-gradient-to-b from-[#FFF8F4] to-white p-4 shadow-[0_8px_24px_rgba(255,82,0,0.08)]">
                  <div className="flex items-center gap-2.5">
                    <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-[#FFF0E7] text-[#FF5200]">
                      <ShieldCheck aria-hidden="true" className="size-4" />
                    </span>
                    <div>
                      <h3 className="text-sm font-extrabold leading-tight text-[#110500]">
                        Confirm your order
                      </h3>
                      <p className="text-[10px] text-swiggy-muted">
                        Review the safety receipt, then approve.
                      </p>
                    </div>
                  </div>
                  <div className="space-y-2 rounded-xl border border-[#F2D1C4] bg-white p-3 text-xs text-[#30231F]">
                    <p className="flex items-center gap-1.5 text-[11px] font-extrabold text-[#110500]">
                      <ShieldCheck aria-hidden="true" className="size-3.5 text-[#1BA672]" />
                      Safety receipt
                    </p>
                    <div className="flex items-center justify-between gap-2 rounded-lg bg-emerald-50/70 px-2.5 py-1.5 text-[11px]">
                      <span className="text-[#3F4A44]">Diet check</span>
                      <span className="font-extrabold text-emerald-700">
                        {pending.preview.safety_receipt.diet} ✓
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 rounded-lg bg-[#FAFBFC] px-2.5 py-1.5 text-[11px]">
                      <span className="text-[#3F4A44]">Allergens</span>
                      <span className="min-w-0 truncate font-bold text-[#2B1A12]">
                        {pending.preview.safety_receipt.allergen_checks.length > 0
                          ? `no ${pending.preview.safety_receipt.allergen_checks.join(', ')}`
                          : 'none listed'}
                      </span>
                    </div>
                    <p className="flex items-start gap-1.5 pt-0.5 text-[10px] leading-4 text-swiggy-muted">
                      <CheckCircle2
                        aria-hidden="true"
                        className="mt-0.5 size-3.5 shrink-0 text-[#1BA672]"
                      />
                      Checks passed. The receipt reports what the data says and cannot promise
                      a kitchen has no cross-contamination.
                    </p>
                  </div>
                  <div className="space-y-1.5 rounded-xl border border-dashed border-[#F2D1C4] bg-white/70 p-3 text-xs">
                    {pending.preview.items.map((item) => (
                      <div className="flex justify-between gap-2" key={item.dish_id}>
                        <span className="min-w-0 truncate text-[#30231F]">
                          <span className="mr-1 font-extrabold text-[#FF5200]">
                            {item.qty}×
                          </span>
                          {item.name}
                        </span>
                        <span className="shrink-0 font-bold">
                          {currency.format(item.subtotal)}
                        </span>
                      </div>
                    ))}
                    <div className="flex justify-between gap-2 border-t border-[#F2D1C4] pt-2 text-sm font-extrabold text-[#110500]">
                      <span className="inline-flex items-center gap-1 text-[11px] text-[#635B56]">
                        <Clock3 aria-hidden="true" className="size-3 text-[#FF5200]" />
                        ETA {pending.preview.eta_minutes} min
                      </span>
                      <span>{currency.format(pending.total)}</span>
                    </div>
                    <p className="pt-1 text-[10px] leading-4 text-swiggy-muted">
                      Expires at{' '}
                      {new Date(pending.expires_at).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                      . Changing the cart voids this confirmation.
                    </p>
                  </div>
                  {pending.needs_high_value_ack ? (
                    <label className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                      <input
                        checked={highValueAck}
                        className="mt-0.5 accent-[#FF5200]"
                        onChange={(event) => setHighValueAck(event.target.checked)}
                        type="checkbox"
                      />
                      <span>I acknowledge this high-value order (over ₹2,000).</span>
                    </label>
                  ) : null}
                  <div className="flex gap-2">
                    <button
                      className="min-h-11 flex-1 rounded-xl bg-gradient-to-r from-[#FF5200] to-[#FF7A1A] px-3 py-2.5 text-xs font-extrabold text-white shadow-[0_6px_16px_rgba(255,82,0,0.24)] transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-50"
                      disabled={loading || (pending.needs_high_value_ack && !highValueAck)}
                      onClick={() => void handleConfirm('confirm')}
                      type="button"
                    >
                      {loading ? 'Placing…' : 'Confirm order'}
                    </button>
                    <button
                      className="min-h-11 rounded-xl border border-swiggy-border bg-white px-4 py-2.5 text-xs font-bold text-[#4B4F57] transition hover:bg-swiggy-canvas disabled:opacity-50"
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
                <section className="space-y-2 rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-50 to-white p-4 shadow-[0_6px_20px_rgba(16,185,129,0.08)]">
                  <div className="flex items-center gap-2.5">
                    <span className="grid size-9 shrink-0 place-items-center rounded-full bg-emerald-100 text-emerald-700">
                      <CheckCircle2 aria-hidden="true" className="size-5" />
                    </span>
                    <div className="min-w-0">
                      <h3 className="text-sm font-extrabold leading-tight text-emerald-900">
                        Order placed
                      </h3>
                      <p className="font-mono text-[10px] text-emerald-700">
                        #{order.id.slice(0, 8)}
                      </p>
                    </div>
                    <span className="ml-auto shrink-0 rounded-full bg-white px-2.5 py-1 text-[10px] font-extrabold text-emerald-700 ring-1 ring-emerald-200">
                      {order.status.replaceAll('_', ' ')}
                    </span>
                  </div>
                  <Link
                    className="flex min-h-10 w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-extrabold text-white transition hover:bg-emerald-800"
                    href={`/student/orders/${order.id}`}
                    onClick={() => setOpen(false)}
                  >
                    <ReceiptText aria-hidden="true" className="size-4" />
                    Track this order
                    <ArrowRight aria-hidden="true" className="size-3.5" />
                  </Link>
                </section>
              ) : null}
            </div>

            {error ? (
              <div className="mx-4 mb-2 flex items-center justify-between gap-2 rounded-xl border border-red-100 bg-red-50 px-3 py-2 text-xs text-red-700">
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
              className="safe-bottom flex items-center gap-2 border-t border-swiggy-border bg-white/95 px-4 pt-3 backdrop-blur"
              onSubmit={(event) => {
                event.preventDefault()
                void sendMessage()
              }}
            >
              <div className="flex min-w-0 flex-1 items-center gap-2 rounded-full border border-swiggy-border bg-[#FAFBFC] px-4 py-1.5 transition focus-within:border-[#FF5200] focus-within:bg-white focus-within:shadow-[0_0_0_3px_rgba(255,82,0,0.08)]">
                <Sparkles aria-hidden="true" className="size-4 shrink-0 text-[#FF5200]" />
                <input
                  className="min-w-0 flex-1 bg-transparent py-1.5 text-sm text-swiggy-ink outline-none placeholder:text-swiggy-muted"
                  onChange={(event) => setInput(event.target.value)}
                  placeholder="Ask Genie for dishes, edits or checkout…"
                  value={input}
                />
              </div>
              <button
                aria-label="Send message"
                className="grid size-11 shrink-0 place-items-center rounded-full bg-gradient-to-br from-[#FF5200] to-[#FF7A1A] text-white shadow-[0_6px_16px_rgba(255,82,0,0.25)] transition hover:brightness-105 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 disabled:shadow-none"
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
