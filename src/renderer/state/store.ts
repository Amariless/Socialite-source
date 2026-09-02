import { create } from 'zustand'
import { nanoid } from 'nanoid'
import type { AppState, CatalogService } from '../../shared/types'
import { DEFAULT_SETTINGS } from '../../shared/types'

export interface BrowserTab {
  id: string
  url: string
  title: string
  favicon?: string
  loading: boolean
}

interface UiState {
  state: AppState
  catalog: CatalogService[]
  loaded: boolean
  activeInstanceId: string | null
  unread: Record<string, number>
  addServiceOpen: boolean
  settingsOpen: boolean
  commandPaletteOpen: boolean
  inboxOpen: boolean
  // Mientras se arrastra el borde del panel de redes: las vistas nativas (Gmail,
  // Outlook) se ocultan, igual que con los modales, porque al ser una capa nativa
  // aparte se pintarían por delante del overlay que captura el arrastre.
  sidebarResizing: boolean
  contextMenuOpen: boolean

  // Pestañas de navegador "normales" (no son redes fijas del perfil, viven en un
  // panel arriba, aparte de la lista de servicios). No se persisten entre reinicios.
  mainView: 'service' | 'browser'
  browserTabs: BrowserTab[]
  activeBrowserTabId: string | null

  init: () => Promise<void>
  setActiveInstance: (instanceId: string | null) => void
  setUnread: (instanceId: string, count: number) => void
  openAddService: (open: boolean) => void
  openSettings: (open: boolean) => void
  openCommandPalette: (open: boolean) => void
  openInbox: (open: boolean) => void
  setSidebarResizing: (resizing: boolean) => void
  setContextMenuOpen: (open: boolean) => void

  openNewBrowserTab: (url?: string) => string
  closeBrowserTab: (id: string) => void
  setActiveBrowserTab: (id: string) => void
  updateBrowserTab: (id: string, patch: Partial<BrowserTab>) => void
  showBrowserPanel: () => void
}

const NEW_TAB_URL = 'https://www.google.com'

export const useStore = create<UiState>((set, get) => ({
  state: { profiles: [], settings: DEFAULT_SETTINGS, extensions: [], version: 1 },
  catalog: [],
  loaded: false,
  activeInstanceId: null,
  unread: {},
  addServiceOpen: false,
  settingsOpen: false,
  commandPaletteOpen: false,
  inboxOpen: false,
  sidebarResizing: false,
  contextMenuOpen: false,

  mainView: 'service',
  browserTabs: [],
  activeBrowserTabId: null,

  init: async () => {
    const [state, catalog] = await Promise.all([window.socialite.getState(), window.socialite.getCatalog()])
    const active = state.profiles.find((p) => p.id === state.settings.activeProfileId) ?? state.profiles[0]
    const firstService = active?.services.slice().sort((a, b) => a.order - b.order)[0]
    set({ state, catalog, loaded: true, activeInstanceId: firstService?.instanceId ?? null })

    window.socialite.onStateChanged((next) => {
      set((prev) => {
        const stillExists = next.profiles
          .find((p) => p.id === next.settings.activeProfileId)
          ?.services.some((s) => s.instanceId === prev.activeInstanceId)
        return { state: next, activeInstanceId: stillExists ? prev.activeInstanceId : prev.activeInstanceId }
      })
    })
  },

  setActiveInstance: (instanceId) => set({ activeInstanceId: instanceId, mainView: 'service' }),
  setUnread: (instanceId, count) =>
    set((prev) => ({ unread: { ...prev.unread, [instanceId]: count } })),
  openAddService: (open) => set({ addServiceOpen: open }),
  openSettings: (open) => set({ settingsOpen: open }),
  openCommandPalette: (open) => set({ commandPaletteOpen: open }),
  openInbox: (open) => set({ inboxOpen: open }),
  setSidebarResizing: (resizing) => set({ sidebarResizing: resizing }),
  setContextMenuOpen: (open) => set({ contextMenuOpen: open }),

  openNewBrowserTab: (url) => {
    const id = nanoid(10)
    const tab: BrowserTab = { id, url: url || NEW_TAB_URL, title: 'Nueva pestaña', loading: true }
    set((prev) => ({ browserTabs: [...prev.browserTabs, tab], activeBrowserTabId: id, mainView: 'browser' }))
    return id
  },

  closeBrowserTab: (id) => {
    set((prev) => {
      const remaining = prev.browserTabs.filter((t) => t.id !== id)
      const wasActive = prev.activeBrowserTabId === id
      const nextActive = wasActive ? (remaining[remaining.length - 1]?.id ?? null) : prev.activeBrowserTabId
      return {
        browserTabs: remaining,
        activeBrowserTabId: nextActive,
        mainView: remaining.length === 0 ? 'service' : prev.mainView
      }
    })
  },

  setActiveBrowserTab: (id) => set({ activeBrowserTabId: id, mainView: 'browser' }),

  updateBrowserTab: (id, patch) =>
    set((prev) => ({ browserTabs: prev.browserTabs.map((t) => (t.id === id ? { ...t, ...patch } : t)) })),

  showBrowserPanel: () => {
    const { browserTabs, activeBrowserTabId, openNewBrowserTab } = get()
    if (browserTabs.length === 0) {
      openNewBrowserTab()
    } else {
      set({ mainView: 'browser', activeBrowserTabId: activeBrowserTabId ?? browserTabs[0].id })
    }
  }
}))

export function activeProfile(state: AppState) {
  return state.profiles.find((p) => p.id === state.settings.activeProfileId) ?? state.profiles[0] ?? null
}

export function useActiveProfile() {
  return useStore((s) => activeProfile(s.state))
}
