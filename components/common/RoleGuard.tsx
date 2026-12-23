'use client'

import { useEffect, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ApiError, profileApi, profileQueryKeys } from '@/services/api/client'
import { useAuthStore } from '@/store/useAuthStore'
import { ErrorState } from '@/components/common/ErrorState'
import { LoadingState } from '@/components/common/LoadingState'

export function RoleGuard({ children }: Readonly<{ children: ReactNode }>) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const clearSession = useAuthStore((state) => state.clearSession)

  const profileQuery = useQuery({
    queryKey: profileQueryKeys.current,
    queryFn: profileApi.get,
    retry: false,
  })

  useEffect(() => {
    if (!profileQuery.isError) return
    if (profileQuery.error instanceof ApiError && profileQuery.error.status === 401) {
      clearSession()
      queryClient.clear()
      router.replace('/login')
    }
  }, [clearSession, profileQuery.error, profileQuery.isError, queryClient, router])

  if (profileQuery.isLoading) {
    return <LoadingState label="Checking your Twiggy account..." />
  }

  if (profileQuery.isError) {
    if (profileQuery.error instanceof ApiError && profileQuery.error.status === 401) {
      return <LoadingState label="Redirecting to sign in..." />
    }
    return (
      <div className="space-y-3">
        <ErrorState message="We couldn't load your Twiggy profile." />
        <button
          className="min-h-10 rounded-xl border border-[#E8DAD5] bg-white px-4 text-sm font-bold text-[#30231F]"
          onClick={() => void profileQuery.refetch()}
          type="button"
        >
          Try again
        </button>
      </div>
    )
  }

  return <>{children}</>
}
