'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { CircleUserRound, ReceiptText, UtensilsCrossed } from 'lucide-react'

const navItems = [
  { label: 'Food', href: '/student/home', icon: UtensilsCrossed },
  { label: 'Orders', href: '/student/orders', icon: ReceiptText },
  { label: 'Account', href: '/student/profile', icon: CircleUserRound },
]

export function StudentBottomNav() {
  const pathname = usePathname()

  const isActive = (href: string) => {
    if (href === '/student/home') return pathname === href
    return pathname === href || pathname.startsWith(`${href}/`)
  }

  return (
    <nav
      aria-label="Student navigation"
      className="safe-bottom-nav fixed bottom-0 left-1/2 z-40 w-full max-w-[430px] -translate-x-1/2 border-t border-swiggy-border/80 bg-white/95 px-3 pt-2 shadow-[0_-8px_30px_rgba(2,6,12,0.06)] backdrop-blur-xl"
    >
      <div className="grid grid-cols-3">
        {navItems.map((item) => {
          const active = isActive(item.href)
          const Icon = item.icon
          return (
            <Link
              aria-current={active ? 'page' : undefined}
              className={`group flex min-h-[56px] min-w-0 flex-col items-center justify-center gap-1 rounded-2xl text-[10px] transition-colors ${
                active ? 'font-extrabold text-swiggy-orange' : 'font-semibold text-swiggy-muted'
              }`}
              href={item.href}
              key={item.label}
            >
              <span
                className={`grid h-7 min-w-11 place-items-center rounded-full transition-colors ${
                  active
                    ? 'bg-swiggy-orange-soft text-swiggy-orange'
                    : 'text-swiggy-muted group-hover:bg-swiggy-canvas'
                }`}
              >
                <Icon
                  aria-hidden="true"
                  className="size-[19px]"
                  strokeWidth={active ? 2.6 : 2}
                />
              </span>
              <span className="max-w-full truncate tracking-[0.01em]">{item.label}</span>
            </Link>
          )
        })}
      </div>
    </nav>
  )
}
