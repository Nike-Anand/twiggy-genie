'use client'

import type { ReactNode } from 'react'
import { RoleGuard } from '@/components/common/RoleGuard'
import { GenieDrawer } from '@/components/student/GenieDrawer'
import { StudentShell } from '@/components/student/StudentShell'
import { StudentNavigation } from '@/components/student/StudentNavigation'

export default function StudentLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <RoleGuard>
      <StudentShell>
        <StudentNavigation />
        <main className="px-4 pb-36">{children}</main>
        <GenieDrawer />
      </StudentShell>
    </RoleGuard>
  )
}
