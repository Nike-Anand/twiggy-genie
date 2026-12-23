'use client'

import { usePathname, useRouter } from 'next/navigation'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronRight, LogOut, MapPin } from 'lucide-react'
import {
  authApi,
  healthQuery,
  profileApi,
  profileQueryKeys,
} from '@/services/api/client'
import { useAuthStore } from '@/store/useAuthStore'

export function StudentTopBar() {
  const router = useRouter()
  const pathname = usePathname()
  const queryClient = useQueryClient()
  const clearSession = useAuthStore((state) => state.clearSession)

  const profileQuery = useQuery({
    queryKey: profileQueryKeys.current,
    queryFn: profileApi.get,
  })
  const healthQueryResult = useQuery({
    queryKey: ['backend', 'health'],
    queryFn: healthQuery,
    refetchInterval: 15_000,
    retry: 1,
  })

  const profile = profileQuery.data
  const healthy =
    healthQueryResult.data?.status === 'ok' && healthQueryResult.data.database === 'ok'

  const signOut = async () => {
    await authApi.logout().catch(() => undefined)
    clearSession()
    queryClient.clear()
    router.replace('/login')
  }

  if (pathname === '/student/home') return null

  return (
    <header className="sticky top-0 z-30 border-b border-[#F2D1C4] bg-white/95 px-4 py-3 backdrop-blur">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <span className="flex items-center gap-1 text-sm font-extrabold text-[#110500]">
            {profile?.city ?? 'Twiggy'}
            <ChevronRight aria-hidden="true" className="size-4 text-[#FE5300]" />
          </span>
          <span className="mt-0.5 flex min-w-0 items-center gap-1 text-xs text-[#635B56]">
            <MapPin aria-hidden="true" className="size-3.5 shrink-0 text-[#FE5300]" />
            <span className="truncate">{profile?.address ?? 'Your delivery address'}</span>
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <span
            aria-label={healthy ? 'Backend online' : 'Backend unavailable'}
            className={`size-2 rounded-full ${
              healthQueryResult.isPending
                ? 'bg-[#81736D]'
                : healthy
                  ? 'bg-[#16A34A]'
                  : 'bg-red-500'
            }`}
            role="status"
            title={healthy ? 'Backend online' : 'Backend unavailable'}
          />
          <button
            className="inline-flex size-9 items-center justify-center rounded-full border border-[#F2D1C4] bg-white text-[#110500]"
            onClick={() => void signOut()}
            title="Sign out"
            type="button"
          >
            <LogOut aria-hidden="true" className="size-4" />
            <span className="sr-only">Sign out</span>
          </button>
        </div>
      </div>
    </header>
  )
}
