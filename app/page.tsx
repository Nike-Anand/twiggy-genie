'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { LoadingState } from '@/components/common/LoadingState'
import { profileApi } from '@/services/api/client'

export default function HomePage() {
  const router = useRouter()

  useEffect(() => {
    let active = true
    profileApi
      .get()
      .then(() => {
        if (active) router.replace('/student/home')
      })
      .catch(() => {
        if (active) router.replace('/login')
      })
    return () => {
      active = false
    }
  }, [router])

  return (
    <main className="grid min-h-screen place-items-center bg-swiggy-canvas">
      <LoadingState label="Opening Twiggy..." />
    </main>
  )
}
