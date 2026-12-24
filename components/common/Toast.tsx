'use client'

import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react'

export type ToastTone = 'error' | 'success' | 'info'

export function Toast({
  message,
  tone = 'error',
  onDismiss,
}: Readonly<{
  message: string
  tone?: ToastTone
  onDismiss?: () => void
}>) {
  const styles =
    tone === 'success'
      ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
      : tone === 'info'
        ? 'border-sky-200 bg-sky-50 text-sky-900'
        : 'border-red-200 bg-red-50 text-red-900'
  const Icon = tone === 'success' ? CheckCircle2 : tone === 'info' ? Info : AlertCircle

  return (
    <div
      aria-live="assertive"
      className={`fixed left-1/2 top-[84px] z-[90] flex w-[calc(100%-32px)] max-w-[398px] -translate-x-1/2 items-start gap-2.5 rounded-2xl border px-3.5 py-3 text-xs shadow-[0_12px_32px_rgba(2,6,12,0.16)] ${styles}`}
      role="alert"
    >
      <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <p className="min-w-0 flex-1 font-semibold leading-5">{message}</p>
      {onDismiss ? (
        <button
          aria-label="Dismiss message"
          className="grid size-5 shrink-0 place-items-center rounded-full bg-white/60"
          onClick={onDismiss}
          type="button"
        >
          <X aria-hidden="true" className="size-3" />
        </button>
      ) : null}
    </div>
  )
}
