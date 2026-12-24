'use client'

import { ChevronRight, Menu, Sparkles } from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { healthQuery, profileApi, profileQueryKeys } from '@/services/api/client'
import { SearchRow } from '@/components/student/SearchRow'

type StudentHomeHeaderProps = Readonly<{
  search: string
  onSearchChange: (value: string) => void
  vegetarianOnly: boolean
  onToggleVegetarian: () => void
}>

export function StudentHomeHeader({
  search,
  onSearchChange,
  vegetarianOnly,
  onToggleVegetarian,
}: StudentHomeHeaderProps) {
  const profileQuery = useQuery({
    queryKey: profileQueryKeys.current,
    queryFn: profileApi.get,
  })
  const health = useQuery({
    queryKey: ['backend', 'health'],
    queryFn: healthQuery,
    refetchInterval: 15_000,
    retry: 1,
  })
  const backendOnline =
    health.data?.status === 'ok' && health.data.database === 'ok'

  return (
    <header className="relative overflow-hidden border-b border-white/5 bg-gradient-to-br from-[#061a0c] via-[#0a2414] to-[#10351e] px-4 pb-4 pt-4 text-white">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-10 -top-16 size-44 rounded-full bg-[#FF5200]/15 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -left-12 top-24 size-40 rounded-full bg-emerald-400/10 blur-3xl"
      />
      <div className="relative flex min-h-[56px] items-center justify-between gap-3">
        <div className="min-w-0">
          <span className="inline-flex items-center gap-1 text-[17px] font-extrabold tracking-tight">
            Twiggy
            <ChevronRight aria-hidden="true" className="size-4 text-white/65" />
          </span>
          <p className="mt-0.5 truncate text-xs font-medium text-white/75">
            {profileQuery.data
              ? `${profileQuery.data.city} · ${profileQuery.data.address}`
              : 'Food delivery to your door'}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          <span
            aria-label={backendOnline ? 'Backend online' : 'Backend unavailable'}
            className={`size-2 rounded-full ${backendOnline ? 'bg-[#1BA672]' : 'bg-white/35'}`}
            role="status"
            title={backendOnline ? 'Backend online' : 'Backend unavailable'}
          />
          <a
            aria-label="Open account menu"
            className="grid size-10 place-items-center rounded-full border border-white/20 bg-white/10 text-white transition hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            href="/student/profile"
          >
            <Menu aria-hidden="true" className="size-5" />
          </a>
        </div>
      </div>

      <nav aria-label="Student food sections" className="-mx-1 mt-4 flex items-end gap-2">
        <a
          aria-current="page"
          className="relative flex h-[88px] w-[112px] shrink-0 flex-col items-center justify-end gap-1.5 rounded-t-[22px] border border-b-0 border-white/70 bg-[#163820] pb-2.5 text-sm font-bold text-white shadow-[inset_0_2px_0_rgba(255,255,255,0.22)]"
          href="/student/home"
        >
          <span aria-hidden="true" className="text-[30px] leading-none">
            🍔
          </span>
          Food
        </a>
        <button
          className="flex h-[80px] w-[124px] shrink-0 flex-col items-center justify-end gap-1.5 rounded-t-[22px] border border-white/10 bg-white/[0.07] pb-2.5 text-sm font-semibold text-white/80 transition hover:bg-white/10"
          onClick={() => window.dispatchEvent(new CustomEvent('twiggy:open-genie'))}
          type="button"
        >
          <span className="grid size-8 place-items-center rounded-full bg-white/10">
            <Sparkles aria-hidden="true" className="size-4 text-[#FF5200]" />
          </span>
          Ask Genie
        </button>
      </nav>

      <div className="mt-4">
        <SearchRow
          onChange={onSearchChange}
          onToggleVegetarian={onToggleVegetarian}
          value={search}
          vegetarianOnly={vegetarianOnly}
        />
      </div>
    </header>
  )
}
