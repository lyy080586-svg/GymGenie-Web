import { create } from 'zustand'
import type { ThemeMode, Language } from '@/types'

interface AppState {
  sidebarOpen: boolean
  sidebarCollapsed: boolean
  theme: ThemeMode
  language: Language
  direction: 'ltr' | 'rtl'

  toggleSidebar: () => void
  setSidebarOpen: (open: boolean) => void
  setSidebarCollapsed: (collapsed: boolean) => void
  setTheme: (theme: ThemeMode) => void
  setLanguage: (language: Language) => void
}

export const useAppStore = create<AppState>((set) => ({
  sidebarOpen: true,
  sidebarCollapsed: false,
  theme: (localStorage.getItem('gymgenie-theme') as ThemeMode) || 'light',
  language: (localStorage.getItem('gymgenie-language') as Language) || 'en',
  direction: (localStorage.getItem('gymgenie-language') || 'en') === 'ar' ? 'rtl' : 'ltr',

  toggleSidebar: () => set((state) => ({ sidebarOpen: !state.sidebarOpen })),
  setSidebarOpen: (open) => set({ sidebarOpen: open }),
  setSidebarCollapsed: (collapsed) => set({ sidebarCollapsed: collapsed }),

  setTheme: (theme) => {
    localStorage.setItem('gymgenie-theme', theme)
    if (theme === 'dark') {
      document.documentElement.classList.add('dark')
    } else {
      document.documentElement.classList.remove('dark')
    }
    set({ theme })
  },

  setLanguage: (language) => {
    const dir = language === 'ar' ? 'rtl' : 'ltr'
    localStorage.setItem('gymgenie-language', language)
    document.documentElement.dir = dir
    document.documentElement.lang = language
    set({ language, direction: dir })
  },
}))

