import { create } from 'zustand'
import { persist } from 'zustand/middleware'

interface AuthState {
  token: string | null
  isAuthenticated: boolean
  authDisabled: boolean
  setToken: (token: string) => void
  setAuthDisabled: (disabled: boolean) => void
  logout: () => void
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      token: null,
      isAuthenticated: false,
      authDisabled: false,
      setToken: (token) => set({ token, isAuthenticated: true }),
      setAuthDisabled: (disabled) => set({ authDisabled: disabled, isAuthenticated: disabled }),
      logout: () => set({ token: null, isAuthenticated: false }),
    }),
    {
      name: 'protogen-auth',
    }
  )
)
