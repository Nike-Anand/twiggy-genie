'use client'

import { usePathname } from 'next/navigation'
import { StudentBottomNav } from '@/components/student/StudentBottomNav'
import { StudentTopBar } from '@/components/student/StudentTopBar'

export function StudentNavigation() {
  const pathname = usePathname()
  const hasOwnHeader =
    pathname === '/student/home' || pathname === '/student/profile'

  return (
    <>
      {hasOwnHeader ? null : <StudentTopBar />}
      <StudentBottomNav />
    </>
  )
}
