'use client'

import { FormEvent, useState } from 'react'
import Image from 'next/image'
import { useRouter } from 'next/navigation'
import { useQueryClient } from '@tanstack/react-query'
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Mail,
  MapPin,
  Salad,
} from 'lucide-react'
import { BackendHealthBadge } from '@/components/common/BackendHealthBadge'
import { ErrorState } from '@/components/common/ErrorState'
import { authApi, ApiError } from '@/services/api/client'
import { useAuthStore } from '@/store/useAuthStore'
import { CITY_CENTROIDS, VALID_CITIES } from '@/lib/domain/cities'
import type { Diet } from '@/types/api'

const dietOptions: ReadonlyArray<{ value: Diet; label: string }> = [
  { value: 'veg', label: 'Veg' },
  { value: 'jain', label: 'Jain' },
  { value: 'eggetarian', label: 'Eggetarian' },
  { value: 'nonveg', label: 'Non-veg' },
]

export default function LoginPage() {
  const router = useRouter()
  const queryClient = useQueryClient()
  const setStoredEmail = useAuthStore((state) => state.setEmail)
  const [mode, setMode] = useState<'login' | 'signup'>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [city, setCity] = useState('Bengaluru')
  const [diet, setDiet] = useState<Diet>('veg')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    const normalizedEmail = email.trim()
    if (!normalizedEmail || !normalizedEmail.includes('@')) {
      setError('Enter a valid email address and password.')
      return
    }
    if (!password) {
      setError('Enter your password.')
      return
    }
    if (mode === 'signup' && password.length < 6) {
      setError('Password must be at least 6 characters.')
      return
    }

    setSubmitting(true)
    try {
      if (mode === 'login') {
        await authApi.login({ email: normalizedEmail, password })
      } else {
        const centroid = CITY_CENTROIDS[city] ?? CITY_CENTROIDS.Bengaluru
        await authApi.signup({
          email: normalizedEmail,
          password,
          profile: {
            city,
            address: `${city} Center`,
            lat: centroid.lat,
            lng: centroid.lng,
            diet,
            allergens: [],
            default_budget: 1000,
          },
        })
      }
      setStoredEmail(normalizedEmail.toLowerCase())
      queryClient.clear()
      router.replace('/student/home')
    } catch (reason) {
      setError(
        reason instanceof ApiError
          ? reason.message
          : 'Unable to sign in. Check your connection and try again.',
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="grid min-h-screen place-items-center bg-gradient-to-br from-[#eef7f2] via-[#f8fbf9] to-[#e6f4ec] px-4 py-10">
      <div className="grid w-full max-w-4xl overflow-hidden rounded-[2rem] border border-emerald-950/10 bg-white shadow-xl md:grid-cols-2">
        {/* Left brand panel */}
        <section className="relative hidden overflow-hidden bg-[#125d42] p-8 text-white md:flex md:flex-col md:justify-between">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            alt=""
            aria-hidden="true"
            className="absolute inset-0 h-full w-full object-cover opacity-20"
            src="/food-images/pizza.jpg"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-br from-[#0b3d2c]/95 via-[#125d42]/90 to-[#0b3d2c]/85"
          />
          <div className="relative">
            <div className="flex items-center gap-3">
              <Image
                alt="Twiggy"
                className="size-12 rounded-2xl bg-white/10 object-contain p-1"
                height={48}
                src="/images/logo.png"
                unoptimized
                width={48}
              />
              <div>
                <p className="text-xl font-extrabold tracking-tight">Twiggy</p>
                <p className="text-xs font-medium text-white/70">Genie · Food ordering</p>
              </div>
            </div>
            <h1 className="mt-10 text-4xl font-extrabold leading-tight">
              Your AI Food Partner
            </h1>
            <p className="mt-3 text-sm font-medium text-white/80">Order. Confirm. Track.</p>
            <ul className="mt-8 space-y-3 text-sm text-white/85">
              {[
                'Chat with Genie to find dishes that fit your diet',
                'Every order shows a safety receipt before you confirm',
                'Track live order status and cancel early orders',
              ].map((line) => (
                <li className="flex items-start gap-2.5" key={line}>
                  <CheckCircle2
                    aria-hidden="true"
                    className="mt-0.5 size-4 shrink-0 text-[#8ee0bd]"
                  />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          </div>
          <p className="relative text-xs text-white/60">
            Twiggy Genie · Honest food ordering with evidence
          </p>
        </section>

        {/* Right sign-in panel */}
        <section className="flex flex-col justify-between p-8 sm:p-10">
          <div>
            <div className="mb-6 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 md:hidden">
                <Image
                  alt="Twiggy"
                  className="size-10 rounded-xl object-contain"
                  height={40}
                  src="/images/logo.png"
                  unoptimized
                  width={40}
                />
                <div>
                  <p className="text-base font-extrabold tracking-tight text-slate-900">
                    Twiggy
                  </p>
                  <p className="text-[11px] font-medium text-slate-500">
                    Genie · Food ordering
                  </p>
                </div>
              </div>
              <div className="ml-auto">
                <BackendHealthBadge />
              </div>
            </div>

            <h2 className="mt-4 text-2xl font-bold tracking-tight text-slate-900">
              {mode === 'login' ? 'Sign in' : 'Create your account'}
            </h2>
            <p className="mt-1.5 text-sm text-slate-500">
              {mode === 'login'
                ? 'Use your Twiggy account to open your food workspace.'
                : 'Tell us your city and diet so Genie can check every dish.'}
            </p>

            {error ? (
              <div className="mt-4">
                <ErrorState message={error} />
              </div>
            ) : null}

            <form className="mt-6 space-y-4" onSubmit={submit}>
              <div className="relative">
                <Mail
                  aria-hidden="true"
                  className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-[#125d42]"
                />
                <input
                  aria-label="Email"
                  autoComplete="email"
                  className="w-full rounded-full border border-slate-200 bg-slate-50/70 py-3 pl-11 pr-4 text-sm text-slate-900 outline-none transition focus:border-[#125d42] focus:bg-white"
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="Email"
                  type="email"
                  value={email}
                />
              </div>

              <div className="relative">
                <Lock
                  aria-hidden="true"
                  className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-[#125d42]"
                />
                <input
                  aria-label="Password"
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  className="w-full rounded-full border border-slate-200 bg-slate-50/70 py-3 pl-11 pr-11 text-sm text-slate-900 outline-none transition focus:border-[#125d42] focus:bg-white"
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="Password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                />
                <button
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  onClick={() => setShowPassword((prev) => !prev)}
                  type="button"
                >
                  {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>

              {mode === 'signup' ? (
                <div className="grid grid-cols-2 gap-3">
                  <div className="relative">
                    <MapPin
                      aria-hidden="true"
                      className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-[#125d42]"
                    />
                    <select
                      aria-label="City"
                      className="w-full appearance-none rounded-full border border-slate-200 bg-slate-50/70 py-3 pl-11 pr-3 text-sm text-slate-900 outline-none transition focus:border-[#125d42] focus:bg-white"
                      onChange={(event) => setCity(event.target.value)}
                      value={city}
                    >
                      {VALID_CITIES.map((option) => (
                        <option key={option} value={option}>
                          {option}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="relative">
                    <Salad
                      aria-hidden="true"
                      className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-[#125d42]"
                    />
                    <select
                      aria-label="Diet"
                      className="w-full appearance-none rounded-full border border-slate-200 bg-slate-50/70 py-3 pl-11 pr-3 text-sm text-slate-900 outline-none transition focus:border-[#125d42] focus:bg-white"
                      onChange={(event) => setDiet(event.target.value as Diet)}
                      value={diet}
                    >
                      {dietOptions.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              ) : null}

              <button
                className="flex w-full items-center justify-center gap-2 rounded-full bg-[#125d42] px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-[#0e4d37] disabled:cursor-not-allowed disabled:opacity-60"
                disabled={submitting}
                type="submit"
              >
                {submitting
                  ? mode === 'login'
                    ? 'Signing in…'
                    : 'Creating account…'
                  : mode === 'login'
                    ? 'Continue'
                    : 'Create account'}
                <ArrowRight aria-hidden="true" className="size-4" />
              </button>
            </form>

            <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50/70 p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-amber-900">
                  Demo Account
                </span>
                <span className="text-[11px] font-medium text-amber-700">
                  demo@twiggy.local
                </span>
              </div>
              <p className="mt-1.5 text-xs leading-5 text-amber-900/90">
                Defaults: <strong>Diet:</strong> Veg · <strong>Location:</strong> Bengaluru Center,
                Bengaluru · <strong>Allergens:</strong> peanut · <strong>Budget:</strong> ₹1,000
              </p>
              <button
                type="button"
                disabled={submitting}
                onClick={async () => {
                  setError(null)
                  setSubmitting(true)
                  try {
                    const res = await fetch('/api/auth/demo', { method: 'POST' })
                    if (!res.ok) {
                      setError('Demo sign-in failed')
                      return
                    }
                    router.push('/student/home')
                  } finally {
                    setSubmitting(false)
                  }
                }}
                className="mt-3 w-full rounded-lg bg-amber-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-amber-700 disabled:opacity-50"
              >
                {submitting ? 'Signing in...' : 'One-click Demo Sign In'}
              </button>
            </div>
          </div>

          <div className="mt-8">
            <div className="relative flex items-center justify-center">
              <div className="h-px w-full bg-slate-200" />
              <span className="shrink-0 bg-white px-3 text-[11px] font-semibold tracking-wider text-slate-400">
                TWIGGY GENIE
              </span>
              <div className="h-px w-full bg-slate-200" />
            </div>

            <p className="mt-4 text-center text-xs leading-5 text-slate-500">
              Every order comes with a safety receipt that lists the diet, allergen, budget,
              ETA and opening-hour checks Genie ran.
            </p>

            <button
              className="mx-auto mt-4 flex items-center gap-1.5 text-xs font-semibold text-[#125d42] hover:underline"
              onClick={() => {
                setMode(mode === 'login' ? 'signup' : 'login')
                setError(null)
              }}
              type="button"
            >
              {mode === 'login'
                ? 'Need an account? Sign up'
                : 'Already have an account? Sign in'}
            </button>
          </div>
        </section>
      </div>
    </main>
  )
}
