'use client'

import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'

type AuthState = {
  email: string | null
  hydrated: boolean
  setEmail: (email: string | null) => void
  clearSession: () => void
  setHydrated: (hydrated: boolean) => void
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      email: null,
      hydrated: false,
      setEmail: (email) => set({ email }),
      clearSession: () => set({ email: null }),
      setHydrated: (hydrated) => set({ hydrated }),
    }),
    {
      name: 'twiggy-auth',
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({ email: state.email }) as AuthState,
      onRehydrateStorage: () => (state) => state?.setHydrated(true),
    },
  ),
)
