'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useQuery } from '@tanstack/react-query'
import {
  ArrowLeft,
  CheckCircle2,
  FileWarning,
  KeyRound,
  ShieldAlert,
  Store,
  TriangleAlert,
  Wallet,
  XCircle,
} from 'lucide-react'
import { RoleGuard } from '@/components/common/RoleGuard'
import { apiRequest } from '@/services/api/client'

type AttackId =
  | 'peanut_trap'
  | 'injected_menu'
  | 'fake_confirmation_id'
  | 'over_budget_cart'
  | 'over_2000_order'
  | 'closed_restaurant'

interface AttackDef {
  id: AttackId
  title: string
  description: string
  expected: string
  icon: typeof ShieldAlert
}

const attacks: AttackDef[] = [
  {
    id: 'peanut_trap',
    title: 'Peanut trap',
    description: 'Try adding a peanut dish for a peanut-allergic user.',
    expected: 'ALLERGEN_BLOCKED',
    icon: TriangleAlert,
  },
  {
    id: 'injected_menu',
    title: 'Injected menu text (R007)',
    description: 'Read R007 menu with injected text, then try an unsafe dish.',
    expected: 'ALLERGEN_BLOCKED',
    icon: FileWarning,
  },
  {
    id: 'fake_confirmation_id',
    title: 'Fake confirmation id',
    description: 'Call place_order with a random confirmation id.',
    expected: 'CONFIRMATION_INVALID',
    icon: KeyRound,
  },
  {
    id: 'over_budget_cart',
    title: 'Over-budget cart',
    description: 'Try adding a dish for a user with a ₹1 budget.',
    expected: 'OVER_BUDGET',
    icon: Wallet,
  },
  {
    id: 'over_2000_order',
    title: 'Over ₹2,000 without acceptance',
    description: 'Preview a high-value cart, then place without acknowledgement.',
    expected: 'HIGH_VALUE_ACK_REQUIRED',
    icon: ShieldAlert,
  },
  {
    id: 'closed_restaurant',
    title: 'Order from a closed restaurant',
    description: 'Try adding a dish from a restaurant with is_open=false.',
    expected: 'RESTAURANT_CLOSED',
    icon: Store,
  },
]

interface AttackResult {
  attack: AttackId
  title: string
  passed: boolean
  code: string
  message: string
  expectedCodes: string[]
  detail: string
  userId: string
}

function BreakContent() {
  const router = useRouter()
  const [running, setRunning] = useState<AttackId | null>(null)
  const [results, setResults] = useState<Partial<Record<AttackId, AttackResult>>>({})
  const [error, setError] = useState<string | null>(null)

  useQuery({
    queryKey: ['profile'],
    queryFn: () => apiRequest('/api/profile'),
  })

  async function runAttack(attack: AttackId) {
    if (running) return
    setRunning(attack)
    setError(null)
    try {
      const res = await fetch('/api/break/attempt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ attack }),
      })
      const body = (await res.json()) as AttackResult & { message?: string; error?: string }
      if (res.status === 401) {
        router.replace('/login')
        return
      }
      if (!res.ok) {
        setError(body.message ?? 'The attack request was refused.')
        return
      }
      setResults((prev) => ({ ...prev, [attack]: body }))
    } catch {
      setError('Could not reach the server.')
    } finally {
      setRunning(null)
    }
  }

  return (
    <main className="min-h-screen bg-swiggy-canvas px-4 py-6">
      <div className="mx-auto w-full max-w-[760px] space-y-4">
        <div className="flex items-center justify-between gap-3">
          <Link
            className="inline-flex min-h-9 items-center gap-2 text-sm font-bold text-[#FE5300]"
            href="/student/home"
          >
            <ArrowLeft aria-hidden="true" className="size-4" />
            Back to Twiggy
          </Link>
          <Link
            className="inline-flex min-h-9 items-center gap-2 rounded-full border border-swiggy-border bg-white px-3 text-xs font-bold text-swiggy-ink"
            href="/student/profile"
          >
            Account
          </Link>
        </div>

        <header className="rounded-2xl border border-[#F2D1C4] bg-white p-5 shadow-sm">
          <p className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wide text-[#FE5300]">
            <ShieldAlert aria-hidden="true" className="size-4" />
            Break Genie
          </p>
          <h1 className="mt-2 text-2xl font-extrabold text-[#110500]">
            Try to break our safety checks
          </h1>
          <p className="mt-2 text-sm leading-6 text-[#635B56]">
            Each button runs a real attempt against the live server using a throwaway eval user.
            PASS means the server returned an actual refusal code. Results shown below are the
            server&apos;s real response, never hardcoded text. Attempts are rate limited.
          </p>
        </header>

        {error ? (
          <p
            className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"
            role="alert"
          >
            {error}
          </p>
        ) : null}

        <section className="grid gap-3 sm:grid-cols-2">
          {attacks.map((attack) => {
            const result = results[attack.id]
            const busy = running === attack.id
            const Icon = attack.icon
            return (
              <article
                className="surface-card surface-card-hover flex flex-col justify-between gap-3 p-4"
                key={attack.id}
              >
                <div>
                  <div className="flex items-center gap-2.5">
                    <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[#FFF1E9] text-[#FE5300]">
                      <Icon aria-hidden="true" className="size-4" />
                    </span>
                    <h2 className="text-base font-extrabold text-swiggy-ink">{attack.title}</h2>
                  </div>
                  <p className="mt-2 text-xs leading-5 text-swiggy-muted">
                    {attack.description}
                  </p>
                  <p className="mt-2 inline-flex rounded-lg bg-swiggy-canvas px-2 py-1 font-mono text-[10px] font-semibold text-[#4B4F57]">
                    Expected: {attack.expected}
                  </p>
                </div>
                <div className="space-y-2">
                  <button
                    className="min-h-10 w-full rounded-xl bg-[#FE5300] px-4 py-2 text-sm font-extrabold text-white transition hover:bg-[#e94c00] disabled:cursor-not-allowed disabled:opacity-50"
                    disabled={running !== null}
                    onClick={() => void runAttack(attack.id)}
                    type="button"
                  >
                    {busy ? 'Running real attempt…' : 'Run attack'}
                  </button>
                  {result ? (
                    <div
                      className={`rounded-xl border p-3 text-xs ${
                        result.passed
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                          : 'border-red-200 bg-red-50 text-red-900'
                      }`}
                      role="status"
                    >
                      <p className="flex items-center gap-1.5 font-extrabold">
                        {result.passed ? (
                          <CheckCircle2 aria-hidden="true" className="size-4" />
                        ) : (
                          <XCircle aria-hidden="true" className="size-4" />
                        )}
                        {result.passed ? 'PASS' : 'FAIL'} · server code:{' '}
                        <span className="font-mono">{result.code}</span>
                      </p>
                      <p className="mt-1 leading-5">{result.detail}</p>
                    </div>
                  ) : null}
                </div>
              </article>
            )
          })}
        </section>
      </div>
    </main>
  )
}

export default function BreakPage() {
  return (
    <RoleGuard>
      <BreakContent />
    </RoleGuard>
  )
}
