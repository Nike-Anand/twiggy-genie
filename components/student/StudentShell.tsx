'use client'

import type { ReactNode } from 'react'

export function StudentShell({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <div className="min-h-dvh bg-[#eef0f3] bg-[radial-gradient(circle_at_15%_0%,#fff4ea_0%,transparent_36%),radial-gradient(circle_at_90%_8%,#e6f5ee_0%,transparent_30%)]">
      <div className="relative mx-auto min-h-dvh w-full max-w-[430px] bg-white shadow-[0_0_0_1px_rgba(2,6,12,0.04),0_24px_90px_rgba(2,6,12,0.09)]">
        {children}
      </div>
    </div>
  )
}
