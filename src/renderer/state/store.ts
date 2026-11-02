import { create } from 'zustand'
import { nanoid } from 'nanoid'
import type { AppState, CatalogService } from '../../shared/types'
import { DEFAULT_SETTINGS } from '../../shared/types'
import { registerCustomCatalog } from '../../shared/catalog'

export interface BrowserTab {
  id: string
  // Perfil en el que se abrió: su sesión (cookies) es la de ese perfil aunque después
  // cambies de perfil.
  profileId: string
  url: string
  title: string
  favicon?: string
  loading: boolean
  // Cuándo se creó (para animar su aparición) y si se está cerrando (animación de salida:
  // la pestaña sigue en la lista unos instantes antes de quitarse del todo).
  createdAt: number
  closing?: boolean
}

export interface ConfirmRequest {
  title: string
  message: string
  confirmLabel?: string
  danger?: boolean
  resolve: (ok: boolean) => void
}

interface UiState {
  state: AppState
  catalog: CatalogService[]
  loaded: boolean
  // Iconos de las redes ya descargados en disco (id del catálogo → data URL).
  icons: Record<string, string>
  activeInstanceId: string | null
  // Redes que se han abierto al menos una vez en esta sesión — se quedan montadas
  // (cargadas) al cambiar entre ellas, aunque no estén a la vista, así no hay que
  // volver a cargarlas cada vez. `recentInstances` es el orden de uso: la más reciente
  // primero — es lo que decide a cuál saltar al cerrar la que se está viendo.
  everOpened: Set<string>
  recentInstances: string[]
  unread: Record<string, number>
  addServiceOpen: boolean
  settingsOpen: boolean
  commandPaletteOpen: boolean
  // Mientras se arrastra el borde del panel de redes: las vistas nativas (Gmail,
  // Outlook) se ocultan, igual que con los modales, porque al ser una capa nativa
  // aparte se pintarían por delante del overlay que captura el arrastre.
  sidebarResizing: boolean
  contextMenuOpen: boolean
  // Diálogo de confirmación propio de la app (reemplaza al confirm() del sistema).
  confirmRequest: ConfirmRequest | null

  // Pestañas de navegador "normales" (no son redes fijas del perfil, viven en un
  // panel arriba, aparte de la lista de servicios). No se persisten entre reinicios.
  mainView: 'service' | 'browser'
  browserTabs: BrowserTab[]
  activeBrowserTabId: string | null
  lastClosedTab: BrowserTab | null
  // Se incrementa cada vez que algo pide poner el foco en la barra de dirección (p.ej.
  // el atajo Ctrl+L) — BrowserTabBar observa este número y enfoca su input al cambiar.
  focusAddressToken: number

  init: () => Promise<void>
  setActiveInstance: (instanceId: string | null) => void
  // Mata el proceso de esa red (deja de estar "abierta"/montada) y, si era la que se
  // estaba viendo, salta a la última red usada antes que ella — o a la pantalla por
  // defecto si no queda ninguna otra abierta.
  closeService: (instanceId: string) => void
  setUnread: (instanceId: string, count: number) => void
  openAddService: (open: boolean) => void
  openSettings: (open: boolean) => void
  openCommandPalette: (open: boolean) => void
  setSidebarResizing: (resizing: boolean) => void
  setContextMenuOpen: (open: boolean) => void
  // Muestra el diálogo y resuelve true si el usuario confirma, false si cancela.
  confirmAction: (opts: Omit<ConfirmRequest, 'resolve'>) => Promise<boolean>
  resolveConfirm: (ok: boolean) => void

  openNewBrowserTab: (url?: string) => string
  closeBrowserTab: (id: string) => void
  reopenClosedTab: () => void
  setActiveBrowserTab: (id: string) => void
  updateBrowserTab: (id: string, patch: Partial<BrowserTab>) => void
  focusAddressBar: () => void
}

// Pestaña "de verdad" en blanco, no una navegación forzada a Google — el usuario decide
// a dónde ir escribiendo en la barra de dirección, como una pestaña nueva de cualquier
// navegador normal.
const NEW_TAB_URL = 'about:blank'

// Debe coincidir con la duración de la animación `tab-out` de global.css.
const TAB_CLOSE_MS = 140

// Redes que el usuario cerró a propósito (Ctrl+W, rueda del ratón…): no se vuelven a
// cargar solas en segundo plano hasta que las abra otra vez.
const userClosed = new Set<string>()
const queuedLoads = new Set<string>()

function sameJson(a: unknown, b: unknown): boolean {
  return a === b || JSON.stringify(a) === JSON.stringify(b)
}

function shareStructure(prev: AppState, next: AppState): AppState {
  const profiles = next.profiles.map((np) => {
    const pp = prev.profiles.find((p) => p.id === np.id)
    if (!pp) return np
    const services = np.services.map((ns) => {
      const ps = pp.services.find((s) => s.instanceId === ns.instanceId)
      return ps && sameJson(ps, ns) ? ps : ns
    })
    const servicesSame = services.length === pp.services.length && services.every((s, i) => s === pp.services[i])
    if (servicesSame && sameJson({ ...pp, services: null }, { ...np, services: null })) return pp
    return { ...np, services }
  })
  const profilesSame = profiles.length === prev.profiles.length && profiles.every((p, i) => p === prev.profiles[i])
  return {
    ...next,
    profiles: profilesSame ? prev.profiles : profiles,
    settings: sameJson(prev.settings, next.settings) ? prev.settings : next.settings,
    extensions: sameJson(prev.extensions, next.extensions) ? prev.extensions : next.extensions,
    customServices: sameJson(prev.customServices, next.customServices) ? prev.customServices : next.customServices
  }
}

export const useStore = create<UiState>((set, get) => ({
  state: { profiles: [], settings: DEFAULT_SETTINGS, extensions: [], customServices: [], version: 1 },
  catalog: [],
  loaded: false,
  icons: {},
  activeInstanceId: null,
  everOpened: new Set(),
  recentInstances: [],
  unread: {},
  addServiceOpen: false,
  settingsOpen: false,
  commandPaletteOpen: false,
  sidebarResizing: false,
  contextMenuOpen: false,
  confirmRequest: null,

  mainView: 'service',
  browserTabs: [],
  activeBrowserTabId: null,
  lastClosedTab: null,
  focusAddressToken: 0,

  init: async () => {
    const [state, catalog] = await Promise.all([window.socialite.getState(), window.socialite.getCatalog()])
    registerCustomCatalog(state.customServices)
    // Al abrir la app arranca sin ninguna red seleccionada (pantalla de "elige una red"),
    // no con la primera abierta automáticamente — igual que al matar la última red con
    // Ctrl+W.
    set({ state, catalog, loaded: true, activeInstanceId: null })

    const loadIcons = (): void => {
      window.socialite.getServiceIcons().then((icons) => set({ icons }))
    }
    loadIcons()
    window.socialite.onServiceIconsChanged(loadIcons)
    queueBackgroundLoads()

    window.socialite.onStateChanged((incoming) => {
      registerCustomCatalog(incoming.customServices)
      set((prev) => {
        // Cada cambio llega como un objeto nuevo entero. Se conservan las referencias
        // de lo que no cambió para que los componentes que dependen de un perfil, de
        // una red o de los ajustes no se vuelvan a renderizar sin motivo.
        const next = shareStructure(prev.state, incoming)
        const stillExists = next.profiles.some((p) => p.services.some((s) => s.instanceId === prev.activeInstanceId))
        return { state: next, activeInstanceId: stillExists ? prev.activeInstanceId : null }
      })
      queueBackgroundLoads()
    })
  },

  setActiveInstance: (instanceId) =>
    set((prev) => {
      if (!instanceId) return { activeInstanceId: null, mainView: 'service' }
      userClosed.delete(instanceId)
      const everOpened = prev.everOpened.has(instanceId) ? prev.everOpened : new Set(prev.everOpened).add(instanceId)
      const recentInstances = [instanceId, ...prev.recentInstances.filter((id) => id !== instanceId)]
      return { activeInstanceId: instanceId, mainView: 'service', everOpened, recentInstances }
    }),

  closeService: (instanceId) =>
    set((prev) => {
      if (!prev.everOpened.has(instanceId)) return prev
      userClosed.add(instanceId)
      const everOpened = new Set(prev.everOpened)
      everOpened.delete(instanceId)
      const recentInstances = prev.recentInstances.filter((id) => id !== instanceId)
      // Al matar la red se va su insignia de no leídos: ya no hay nada cargado que la
      // mantenga al día, y un número viejo se quedaría pegado en el icono para siempre.
      const { [instanceId]: _gone, ...unread } = prev.unread
      window.socialite.reportUnread(instanceId, 0)
      if (prev.activeInstanceId !== instanceId) {
        // No es la que se está viendo — se descarga de memoria sin cambiar la vista.
        return { everOpened, recentInstances, unread }
      }
      // Solo se salta a una red del perfil que se está viendo (las de otros perfiles
      // siguen cargadas, pero no tiene sentido mandarte a ellas).
      const mine = new Set(activeProfile(prev.state)?.services.map((x) => x.instanceId) ?? [])
      const nextId = recentInstances.find((id) => mine.has(id)) ?? null
      return { everOpened, recentInstances, unread, activeInstanceId: nextId, mainView: 'service' }
    }),
  setUnread: (instanceId, count) =>
    set((prev) => (prev.unread[instanceId] === count || (count === 0 && prev.unread[instanceId] === undefined) ? prev : { unread: { ...prev.unread, [instanceId]: count } })),
  openAddService: (open) => set({ addServiceOpen: open }),
  openSettings: (open) => set({ settingsOpen: open }),
  openCommandPalette: (open) => set({ commandPaletteOpen: open }),
  setSidebarResizing: (resizing) => set({ sidebarResizing: resizing }),
  setContextMenuOpen: (open) => set({ contextMenuOpen: open }),
  confirmAction: (opts) =>
    new Promise<boolean>((resolve) => {
      // Si ya había un diálogo abierto, se cancela antes de mostrar el nuevo.
      get().confirmRequest?.resolve(false)
      set({ confirmRequest: { ...opts, resolve } })
    }),
  resolveConfirm: (ok) => {
    const req = get().confirmRequest
    set({ confirmRequest: null })
    req?.resolve(ok)
  },

  openNewBrowserTab: (url) => {
    const id = nanoid(10)
    const tab: BrowserTab = { id, profileId: activeProfile(get().state)?.id ?? '', url: url || NEW_TAB_URL, title: '', loading: true, createdAt: Date.now() }
    set((prev) => ({
      browserTabs: [...prev.browserTabs, tab],
      activeBrowserTabId: id,
      mainView: 'browser',
      // Una pestaña en blanco deja el cursor listo en la barra de dirección.
      focusAddressToken: url ? prev.focusAddressToken : prev.focusAddressToken + 1
    }))
    return id
  },

  closeBrowserTab: (id) => {
    set((prev) => {
      const live = prev.browserTabs.filter((t) => !t.closing)
      const closedIndex = live.findIndex((t) => t.id === id)
      if (closedIndex < 0) return prev
      const closedTab = live[closedIndex]
      const remaining = live.filter((t) => t.id !== id)
      const wasActive = prev.activeBrowserTabId === id
      // Como en un navegador normal: al cerrar la pestaña activa, salta a la que
      // queda en su misma posición (la de su derecha, o la de su izquierda si era
      // la última) — no siempre a la última de la lista.
      const nextActive = wasActive ? (remaining[Math.min(closedIndex, remaining.length - 1)]?.id ?? null) : prev.activeBrowserTabId
      return {
        // La pestaña se marca como "cerrándose" y se quita de verdad cuando acaba su animación.
        browserTabs: prev.browserTabs.map((t) => (t.id === id ? { ...t, closing: true } : t)),
        activeBrowserTabId: nextActive,
        mainView: remaining.length === 0 ? 'service' : prev.mainView,
        lastClosedTab: { ...closedTab, closing: undefined }
      }
    })
    setTimeout(() => set((prev) => ({ browserTabs: prev.browserTabs.filter((t) => !(t.id === id && t.closing)) })), TAB_CLOSE_MS)
  },

  reopenClosedTab: () => {
    set((prev) => {
      if (!prev.lastClosedTab) return prev
      return {
        browserTabs: [...prev.browserTabs, prev.lastClosedTab],
        activeBrowserTabId: prev.lastClosedTab.id,
        mainView: 'browser',
        lastClosedTab: null
      }
    })
  },

  setActiveBrowserTab: (id) => set({ activeBrowserTabId: id, mainView: 'browser' }),

  updateBrowserTab: (id, patch) =>
    set((prev) => ({ browserTabs: prev.browserTabs.map((t) => (t.id === id ? { ...t, ...patch } : t)) })),

  focusAddressBar: () => set((prev) => ({ focusAddressToken: prev.focusAddressToken + 1 }))
}))

// Al abrir Socialite no se carga ninguna red por su cuenta: todo empieza de cero y abres
// lo que quieras (nada se pone a reproducir solo). La única excepción son las redes que
// TÚ marcaste con "Mantener siempre activa" (p.ej. WhatsApp): esas se cargan ocultas,
// de una en una, para que sus notificaciones lleguen sin tener que abrirlas.
function queueBackgroundLoads(): void {
  const { state, everOpened } = useStore.getState()
  const pending = state.profiles
    .flatMap((p) => p.services)
    .filter((svc) => svc.keepAlive && !everOpened.has(svc.instanceId) && !userClosed.has(svc.instanceId) && !queuedLoads.has(svc.instanceId))
  pending.forEach((svc, i) => {
    queuedLoads.add(svc.instanceId)
    setTimeout(() => {
      queuedLoads.delete(svc.instanceId)
      useStore.setState((prev) =>
        prev.everOpened.has(svc.instanceId) || userClosed.has(svc.instanceId) ? prev : { everOpened: new Set(prev.everOpened).add(svc.instanceId) }
      )
    }, 500 + i * 1500)
  })
}

export function activeProfile(state: AppState) {
  return state.profiles.find((p) => p.id === state.settings.activeProfileId) ?? state.profiles[0] ?? null
}

export function useActiveProfile() {
  return useStore((s) => activeProfile(s.state))
}
