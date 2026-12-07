import { create } from 'zustand'
import { authApi } from '../api/client'

interface ConfigState {
  pymeshlabAvailable: boolean
  device: string
  loaded: boolean
  fetchConfig: () => Promise<void>
}

export const useConfigStore = create<ConfigState>((set, get) => ({
  pymeshlabAvailable: false,
  device: 'unknown',
  loaded: false,

  fetchConfig: async () => {
    if (get().loaded) return
    try {
      const res = await authApi.getInfo()
      set({
        pymeshlabAvailable: res.data.pymeshlab_available,
        device: res.data.device,
        loaded: true,
      })
    } catch {
      set({ loaded: true })
    }
  },
}))
