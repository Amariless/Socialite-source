import { create } from 'zustand'
import { nanoid } from 'nanoid'
import type { AppState, CatalogService, Profile, ZoomState } from '../../shared/types'
import { DEFAULT_SETTINGS } from '../../shared/types'
import { registerCustomCatalog, getCatalogEntry } from '../../shared/catalog'
import type { Bookmark, DownloadItem, LoadErrorKind } from '../../shared/browser'
import { PRIVATE_WINDOW_PROFILE, isPrivateWindow } from '../lib/privateWindow'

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
  pinned?: boolean
  // Pestaña privada: sesión en memoria, sin historial.
  private?: boolean
  // Página propia de la app (no hay <webview>): el historial se abre como una pestaña más.
  page?: 'history'

  muted?: boolean
  audible?: boolean
  // Identificador del contenido de su <webview>, una vez cargado (para el zoom).
  wcId?: number
  // Descargada para ahorrar memoria; se vuelve a cargar al mirarla. `savedHistory`: el
  // proceso principal guarda su historial para devolvérselo.
  asleep?: boolean
  savedHistory?: boolean
  // La página no cargó (o se cerró sola): se enseña el motivo en vez de un blanco.
  error?: { kind: LoadErrorKind; code?: number; url: string }
}

// Paneles del navegador que se abren por encima del contenido.
export type BrowserPanel = 'bookmarks' | 'history' | 'downloads' | 'extensions' | 'tabs' | null

// Aviso breve que confirma lo que acaba de pasar (borrado, copia, guardado…).
export interface Toast {
  id: number
  text: string
  kind: 'success' | 'info' | 'error'
  // Un botón en el propio aviso (p. ej. "Deshacer"); con él el aviso dura más.
  action?: { label: string; run: () => void }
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
  // Pestaña de Ajustes que se abre al mostrarlos (null = la primera).
  settingsTab: string | null
  // Ajuste concreto al que hay que llevar la vista (clave de su texto).
  settingsTarget: string | null
  commandPaletteOpen: boolean
  // Mientras se arrastra el borde del panel de redes: las vistas nativas (Gmail,
  // Outlook) se ocultan, igual que con los modales, porque al ser una capa nativa
  // aparte se pintarían por delante del overlay que captura el arrastre.
  sidebarResizing: boolean
  contextMenuOpen: boolean
  // Alto del aviso de versión nueva (0 si no se ve): las vistas nativas le dejan sitio.
  updateNoticeHeight: number
  // Diálogo de confirmación propio de la app (reemplaza al confirm() del sistema).
  confirmRequest: ConfirmRequest | null
  toasts: Toast[]

  // Pestañas de navegador "normales" (no son redes fijas del perfil, viven en un
  // panel arriba, aparte de la lista de servicios). No se persisten entre reinicios.
  mainView: 'service' | 'browser'
  // Las de TODOS los perfiles (siguen cargadas al cambiar de perfil), pero cada perfil solo
  // ve y maneja las suyas.
  browserTabs: BrowserTab[]
  // La que está delante en el perfil activo.
  activeBrowserTabId: string | null
  // La que tenía delante cada uno de los demás perfiles, para recuperarla al volver.
  tabByProfile: Record<string, string | null>
  // Pestañas cerradas que se pueden reabrir, la última al final.
  closedTabs: BrowserTab[]
  // Se incrementa cada vez que algo pide poner el foco en la barra de dirección (p.ej.
  // el atajo Ctrl+L) — BrowserTabBar observa este número y enfoca su input al cambiar.
  focusAddressToken: number
  // Lo escrito a medias en la barra de dirección de cada pestaña: sobrevive a cambiar de
  // pestaña, de red o de perfil.
  addressDrafts: Record<string, string>
  bookmarks: Bookmark[]
  // Accesos fijados en la pestaña nueva y la imagen de fondo elegida (data URL; se carga al
  // enseñar una pestaña nueva, no al arrancar).
  shortcuts: Bookmark[]
  newTabImage: string | null
  newTabImageLoaded: boolean
  downloads: DownloadItem[]
  panel: BrowserPanel
  // Zoom de cada página cargada (ver zoomKey). `bump` cuenta los cambios del usuario.
  zoom: Record<string, ZoomState & { bump: number }>

  init: () => Promise<void>
  setActiveInstance: (instanceId: string | null) => void
  // Mata el proceso de esa red (deja de estar "abierta"/montada) y, si era la que se
  // estaba viendo, salta a la última red usada antes que ella — o a la pantalla por
  // defecto si no queda ninguna otra abierta.
  closeService: (instanceId: string) => void
  setUnread: (instanceId: string, count: number) => void
  openAddService: (open: boolean) => void
  openSettings: (open: boolean, tab?: string, target?: string) => void
  openCommandPalette: (open: boolean) => void
  setSidebarResizing: (resizing: boolean) => void
  setContextMenuOpen: (open: boolean) => void
  setUpdateNoticeHeight: (height: number) => void
  // Muestra el diálogo y resuelve true si el usuario confirma, false si cancela.
  confirmAction: (opts: Omit<ConfirmRequest, 'resolve'>) => Promise<boolean>
  resolveConfirm: (ok: boolean) => void
  toast: (text: string, kind?: Toast['kind'], action?: Toast['action']) => void
  dismissToast: (id: number) => void
  // Abre el historial como pestaña (o va a la que ya está abierta en este perfil).
  openHistoryTab: () => void
  // Abre una ventana privada del perfil activo (sin sesiones, como un incógnito).
  openPrivateWindow: (url?: string) => void

  // `profileId` solo hace falta cuando la pide una red de otro perfil que sigue cargada;
  // `background` la abre sin cambiar a ella.
  openNewBrowserTab: (url?: string, opts?: { private?: boolean; profileId?: string; background?: boolean; page?: 'history' }) => string
  togglePinTab: (id: string) => void
  // Pone la pestaña `id` en el lugar de `targetId` (arrastrar para reordenar).
  moveBrowserTab: (id: string, targetId: string) => void
  closeOtherTabs: (id: string) => void
  closeTabsToRight: (id: string) => void
  setAddressDraft: (id: string, text: string | null) => void
  setPanel: (panel: BrowserPanel) => void
  loadNewTabImage: () => void
  setNewTabImage: (image: string | null) => void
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
export const HISTORY_URL = 'socialite://history'
let toastSeq = 0

// Debe coincidir con la duración de la animación `tab-out` de global.css.
const TAB_CLOSE_MS = 140
const CLOSED_TABS_MAX = 25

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

// Bajo qué nombre se guarda el zoom de una página: las redes por su red, las pestañas por
// el identificador de su contenido.
export function zoomKey(target: { wcId?: number; instanceId?: string }): string {
  return target.instanceId ? `svc:${target.instanceId}` : `wc:${target.wcId}`
}

// Las pestañas abiertas de un perfil, en el orden en que se ven.
export function profileTabs(tabs: BrowserTab[], profileId: string): BrowserTab[] {
  return tabs.filter((t) => t.profileId === profileId && !t.closing)
}

// Lo que cambia en las pestañas cuando cambia el estado de la app: se quitan las de perfiles
// borrados y, al cambiar de perfil, se guarda la que había delante y se recupera la del otro.
function tabsAfterStateChange(prev: UiState, next: AppState): Partial<UiState> {
  const alive = new Set(next.profiles.map((p) => p.id))
  const orphans = prev.browserTabs.some((t) => !alive.has(t.profileId)) || prev.closedTabs.some((t) => !alive.has(t.profileId))
  const browserTabs = orphans ? prev.browserTabs.filter((t) => alive.has(t.profileId)) : prev.browserTabs
  const cleanup = orphans ? { browserTabs, closedTabs: prev.closedTabs.filter((t) => alive.has(t.profileId)) } : {}
  const before = activeProfile(prev.state)?.id
  const profile = activeProfile(next)
  if (before === profile?.id) return cleanup
  const tabByProfile = before && alive.has(before) ? { ...prev.tabByProfile, [before]: prev.activeBrowserTabId } : prev.tabByProfile
  const mine = profile ? profileTabs(browserTabs, profile.id) : []
  const remembered = profile ? tabByProfile[profile.id] : null
  return {
    ...cleanup,
    tabByProfile,
    activeBrowserTabId: mine.find((t) => t.id === remembered)?.id ?? mine[0]?.id ?? null,
    mainView: 'service',
    panel: null,
    // Una red recién elegida (aviso o buscador rápido) ya es del perfil nuevo y se mantiene.
    activeInstanceId: profile?.services.some((s) => s.instanceId === prev.activeInstanceId) ? prev.activeInstanceId : null
  }
}

export const useStore = create<UiState>((set, get) => ({
  state: { profiles: [], settings: DEFAULT_SETTINGS, extensions: [], customServices: [], version: 1 },
  catalog: [],
  loaded: false,
  icons: {},
  activeInstanceId: null,
  everOpened: new Set(),
  recentInstances: loadRecent(),
  unread: {},
  addServiceOpen: false,
  settingsOpen: false,
  settingsTab: null,
  settingsTarget: null,
  commandPaletteOpen: false,
  sidebarResizing: false,
  contextMenuOpen: false,
  updateNoticeHeight: 0,
  confirmRequest: null,
  toasts: [],

  mainView: 'service',
  browserTabs: [],
  activeBrowserTabId: null,
  tabByProfile: {},
  closedTabs: [],
  focusAddressToken: 0,
  addressDrafts: {},
  bookmarks: [],
  shortcuts: [],
  newTabImage: null,
  newTabImageLoaded: false,
  downloads: [],
  panel: null,
  zoom: {},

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
    if (!isPrivateWindow) queueBackgroundLoads()
    // Se recuerda en qué redes estabas, también entre arranques (inicio: "Seguir en…").
    if (!isPrivateWindow) useStore.subscribe((s, prev) => s.recentInstances !== prev.recentInstances && saveRecent(s.recentInstances))

    window.socialite.onZoomChanged((state) => {
      const name = zoomKey(state)
      set((prev) => {
        const before = prev.zoom[name]
        if (before && !state.user && before.factor === state.factor && before.base === state.base) return prev
        return { zoom: { ...prev.zoom, [name]: { ...state, bump: (before?.bump ?? 0) + (state.user ? 1 : 0) } } }
      })
    })
    window.socialite.getBookmarks().then((bookmarks) => set({ bookmarks }))
    window.socialite.onBookmarksChanged((bookmarks) => set({ bookmarks }))
    window.socialite.getShortcuts().then((shortcuts) => set({ shortcuts }))
    window.socialite.onShortcutsChanged((shortcuts) => set({ shortcuts }))
    window.socialite.getDownloads().then((downloads) => set({ downloads }))
    window.socialite.onDownloadsChanged((downloads) => {
      set((prev) => {
        // Una descarga nueva abre la lista, si se está viendo el navegador.
        const fresh = downloads.some((d) => d.state === 'progressing' && !prev.downloads.some((p) => p.id === d.id))
        return { downloads, panel: fresh && prev.mainView === 'browser' && prev.panel === null ? 'downloads' : prev.panel }
      })
    })
    if (!isPrivateWindow) {
      await restoreBrowserSession()
      startSessionSaver()
    }

    window.socialite.onStateChanged((incoming) => {
      registerCustomCatalog(incoming.customServices)
      set((prev) => {
        // Cada cambio llega como un objeto nuevo entero. Se conservan las referencias
        // de lo que no cambió para que los componentes que dependen de un perfil, de
        // una red o de los ajustes no se vuelvan a renderizar sin motivo.
        const next = shareStructure(prev.state, incoming)
        const stillExists = next.profiles.some((p) => p.services.some((s) => s.instanceId === prev.activeInstanceId))
        return { state: next, activeInstanceId: stillExists ? prev.activeInstanceId : null, ...tabsAfterStateChange(prev, next) }
      })
      queueBackgroundLoads()
    })
  },

  setActiveInstance: (instanceId) =>
    set((prev) => {
      if (!instanceId) return { activeInstanceId: null, mainView: 'service', settingsOpen: false }
      userClosed.delete(instanceId)
      const everOpened = prev.everOpened.has(instanceId) ? prev.everOpened : new Set(prev.everOpened).add(instanceId)
      const recentInstances = [instanceId, ...prev.recentInstances.filter((id) => id !== instanceId)]
      return { activeInstanceId: instanceId, mainView: 'service', everOpened, recentInstances, settingsOpen: false }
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
      if (!isPrivateWindow) window.socialite.reportUnread(instanceId, 0)
      if (prev.activeInstanceId !== instanceId) {
        // No es la que se está viendo — se descarga de memoria sin cambiar la vista.
        return { everOpened, recentInstances, unread }
      }
      // Solo se salta a una red del perfil que se está viendo (las de otros perfiles
      // siguen cargadas, pero no tiene sentido mandarte a ellas).
      const mine = new Set(activeProfile(prev.state)?.services.map((x) => x.instanceId) ?? [])
      const nextId = recentInstances.find((id) => mine.has(id) && everOpened.has(id)) ?? null
      return { everOpened, recentInstances, unread, activeInstanceId: nextId }
    }),
  setUnread: (instanceId, count) =>
    set((prev) => (prev.unread[instanceId] === count || (count === 0 && prev.unread[instanceId] === undefined) ? prev : { unread: { ...prev.unread, [instanceId]: count } })),
  openAddService: (open) => set({ addServiceOpen: open }),
  openSettings: (open, tab, target) => set({ settingsOpen: open, settingsTab: open ? (tab ?? null) : null, settingsTarget: open ? (target ?? null) : null }),
  openCommandPalette: (open) => set({ commandPaletteOpen: open }),
  setSidebarResizing: (resizing) => set({ sidebarResizing: resizing }),
  setContextMenuOpen: (open) => set({ contextMenuOpen: open }),
  setUpdateNoticeHeight: (updateNoticeHeight) => set({ updateNoticeHeight }),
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

  toast: (text, kind = 'success', action) => {
    const id = ++toastSeq
    // Máximo 3 a la vez: el más viejo se va.
    set((prev) => ({ toasts: [...prev.toasts, { id, text, kind, ...(action ? { action } : {}) }].slice(-3) }))
    setTimeout(() => get().dismissToast(id), action ? 7000 : kind === 'error' ? 6000 : 3200)
  },
  dismissToast: (id) => set((prev) => (prev.toasts.some((t) => t.id === id) ? { toasts: prev.toasts.filter((t) => t.id !== id) } : prev)),

  openPrivateWindow: (url) => {
    const id = activeProfile(get().state)?.id
    if (id) void window.socialite.openPrivateWindow(id, url)
  },

  openHistoryTab: () => {
    const { browserTabs, state } = get()
    const profileId = activeProfile(state)?.id ?? ''
    const open = browserTabs.find((t) => t.page === 'history' && t.profileId === profileId && !t.closing)
    if (open) {
      get().setActiveBrowserTab(open.id)
      return
    }
    // En una ventana privada no hay historial que guardar, pero la página sigue siendo la del perfil.
    get().openNewBrowserTab(HISTORY_URL, { page: 'history' })
  },

  openNewBrowserTab: (url, opts) => {
    const id = nanoid(10)
    const { state } = get()
    const current = activeProfile(state)?.id ?? ''
    const profileId = state.profiles.some((p) => p.id === opts?.profileId) ? (opts!.profileId as string) : current
    const tab: BrowserTab = {
      id,
      profileId,
      url: url || NEW_TAB_URL,
      title: '',
      loading: !!url && !opts?.page,
      createdAt: Date.now(),
      // En una ventana privada todas las pestañas lo son.
      ...(opts?.private || isPrivateWindow ? { private: true } : {}),
      ...(opts?.page ? { page: opts.page } : {})
    }
    // Un enlace que abre una red de otro perfil se queda en las pestañas de ese perfil,
    // sin sacarte del que estás usando.
    if (profileId !== current) {
      set((prev) => ({ browserTabs: [...prev.browserTabs, tab], tabByProfile: { ...prev.tabByProfile, [profileId]: id } }))
      return id
    }
    if (opts?.background) {
      set((prev) => ({ browserTabs: [...prev.browserTabs, tab], activeBrowserTabId: prev.activeBrowserTabId ?? id }))
      return id
    }
    set((prev) => ({
      browserTabs: [...prev.browserTabs, tab],
      activeBrowserTabId: id,
      panel: null,
      mainView: 'browser',
      settingsOpen: false,
      // Una pestaña en blanco deja el cursor listo en la barra de dirección.
      focusAddressToken: url ? prev.focusAddressToken : prev.focusAddressToken + 1
    }))
    return id
  },

  closeBrowserTab: (id) => {
    const closing = get().browserTabs.find((t) => t.id === id && !t.closing)
    if (!closing) return
    const { profileId } = closing
    set((prev) => {
      const live = profileTabs(prev.browserTabs, profileId)
      const closedIndex = live.findIndex((t) => t.id === id)
      if (closedIndex < 0) return prev
      const remaining = live.filter((t) => t.id !== id)
      // Como en un navegador normal: al cerrar la pestaña activa, salta a la que
      // queda en su misma posición (la de su derecha, o la de su izquierda si era
      // la última) — no siempre a la última de la lista.
      const neighbour = remaining[Math.min(closedIndex, remaining.length - 1)]?.id ?? null
      const current = profileId === activeProfile(prev.state)?.id
      return {
        // La pestaña se marca como "cerrándose" y se quita de verdad cuando acaba su animación.
        browserTabs: prev.browserTabs.map((t) => (t.id === id ? { ...t, closing: true } : t)),
        ...(current
          ? {
              activeBrowserTabId: prev.activeBrowserTabId === id ? neighbour : prev.activeBrowserTabId,
              mainView: remaining.length === 0 ? ('service' as const) : prev.mainView
            }
          : prev.tabByProfile[profileId] === id
            ? { tabByProfile: { ...prev.tabByProfile, [profileId]: neighbour } }
            : {}),
        // Una pestaña privada no se puede reabrir: se perdería su sesión y no debe quedar rastro.
        closedTabs: closing.private ? prev.closedTabs : [...prev.closedTabs, closing].slice(-CLOSED_TABS_MAX),
        addressDrafts: Object.fromEntries(Object.entries(prev.addressDrafts).filter(([k]) => k !== id))
      }
    })
    window.socialite.forgetTabHistory(id)
    setTimeout(() => {
      set((prev) => ({ browserTabs: prev.browserTabs.filter((t) => !(t.id === id && t.closing)) }))
      // Si era la última pestaña privada del perfil, su sesión se vacía.
      if (closing.private && !get().browserTabs.some((t) => t.private && t.profileId === profileId)) {
        void window.socialite.endPrivateSession(profileId)
      }
    }, TAB_CLOSE_MS)
  },

  togglePinTab: (id) =>
    set((prev) => {
      const toggled = prev.browserTabs.map((t) => (t.id === id ? { ...t, pinned: !t.pinned } : t))
      // Las ancladas van primero, cada grupo en su orden.
      return { browserTabs: [...toggled.filter((t) => t.pinned), ...toggled.filter((t) => !t.pinned)] }
    }),

  moveBrowserTab: (id, targetId) =>
    set((prev) => {
      if (id === targetId) return prev
      const from = prev.browserTabs.findIndex((t) => t.id === id)
      const to = prev.browserTabs.findIndex((t) => t.id === targetId)
      if (from < 0 || to < 0 || !!prev.browserTabs[from].pinned !== !!prev.browserTabs[to].pinned) return prev
      const next = [...prev.browserTabs]
      const [moved] = next.splice(from, 1)
      next.splice(to, 0, moved)
      return { browserTabs: next }
    }),

  closeOtherTabs: (id) => {
    const tab = get().browserTabs.find((t) => t.id === id)
    if (!tab) return
    for (const t of profileTabs(get().browserTabs, tab.profileId)) if (t.id !== id && !t.pinned) get().closeBrowserTab(t.id)
  },

  closeTabsToRight: (id) => {
    const tab = get().browserTabs.find((t) => t.id === id)
    if (!tab) return
    const tabs = profileTabs(get().browserTabs, tab.profileId)
    const i = tabs.findIndex((t) => t.id === id)
    if (i >= 0) for (const t of tabs.slice(i + 1)) if (!t.pinned) get().closeBrowserTab(t.id)
  },

  setAddressDraft: (id, text) =>
    set((prev) => {
      if (text === null) {
        if (!(id in prev.addressDrafts)) return prev
        const { [id]: _gone, ...rest } = prev.addressDrafts
        return { addressDrafts: rest }
      }
      return { addressDrafts: { ...prev.addressDrafts, [id]: text } }
    }),

  // El historial ya no es un panel desplegable sino una pestaña.
  setPanel: (panel) => (panel === 'history' ? get().openHistoryTab() : set({ panel })),

  loadNewTabImage: () => {
    if (get().newTabImageLoaded) return
    set({ newTabImageLoaded: true })
    window.socialite.getNewTabBackground().then((newTabImage) => set({ newTabImage }))
  },
  setNewTabImage: (newTabImage) => set({ newTabImage, newTabImageLoaded: true }),

  reopenClosedTab: () => {
    set((prev) => {
      const current = activeProfile(prev.state)?.id
      let i = prev.closedTabs.length - 1
      while (i >= 0 && prev.closedTabs[i].profileId !== current) i -= 1
      if (i < 0) return prev
      // Identificador nuevo: la original puede seguir en su animación de salida.
      const tab: BrowserTab = { ...prev.closedTabs[i], id: nanoid(10), createdAt: Date.now(), loading: true, closing: undefined, audible: false, wcId: undefined, error: undefined, asleep: undefined, savedHistory: undefined }
      const all = [...prev.browserTabs, tab]
      return {
        browserTabs: tab.pinned ? [...all.filter((t) => t.pinned), ...all.filter((t) => !t.pinned)] : all,
        activeBrowserTabId: tab.id,
        mainView: 'browser',
        closedTabs: prev.closedTabs.filter((_, index) => index !== i)
      }
    })
  },

  setActiveBrowserTab: (id) => set((prev) => ({ activeBrowserTabId: id, mainView: 'browser', settingsOpen: false, panel: prev.panel === 'tabs' ? null : prev.panel })),

  updateBrowserTab: (id, patch) =>
    set((prev) => {
      const current = prev.browserTabs.find((t) => t.id === id)
      if (!current) return prev
      // Si la página navega, lo que había escrito a medias deja de tener sentido.
      const urlChanged = patch.url !== undefined && patch.url !== current.url
      return {
        browserTabs: prev.browserTabs.map((t) => (t.id === id ? { ...t, ...patch } : t)),
        ...(urlChanged && id in prev.addressDrafts ? { addressDrafts: Object.fromEntries(Object.entries(prev.addressDrafts).filter(([k]) => k !== id)) } : {})
      }
    }),

  focusAddressBar: () => set((prev) => ({ focusAddressToken: prev.focusAddressToken + 1 }))
}))

// Pestañas del navegador entre arranques ("Al iniciar: restaurar las últimas pestañas").
// Se guardan siempre (salvo las privadas y las que siguen en blanco); solo se recuperan
// si el ajuste lo pide.
async function restoreBrowserSession(): Promise<void> {
  const { state } = useStore.getState()
  if (state.settings.startupTabs !== 'restore') return
  const saved = await window.socialite.getBrowserSession().catch(() => [])
  const profileIds = new Set(state.profiles.map((p) => p.id))
  const tabs: BrowserTab[] = saved
    .filter((t) => profileIds.has(t.profileId))
    .map((t) => ({ id: nanoid(10), profileId: t.profileId, url: t.url, title: t.title, favicon: t.favicon, loading: false, asleep: true, createdAt: 0, ...(t.pinned ? { pinned: true } : {}) }))
  if (tabs.length === 0) return
  // Se ven al abrir el navegador, pero la app arranca como siempre: sin nada seleccionado.
  const current = activeProfile(state)?.id ?? ''
  useStore.setState({ browserTabs: tabs, activeBrowserTabId: profileTabs(tabs, current)[0]?.id ?? null })
}

export function startSessionSaver(): void {
  let timer: ReturnType<typeof setTimeout> | null = null
  let last = ''
  // Como mucho cada 800 ms, sin reiniciar la espera: con cambios continuos (una descarga
  // avanzando) reiniciarla hacía que las pestañas no se guardaran nunca.
  useStore.subscribe(() => {
    if (timer) return
    timer = setTimeout(() => {
      timer = null
      const tabs = useStore.getState().browserTabs
        .filter((t) => !t.private && !t.closing && /^https?:\/\//i.test(t.url))
        .map((t) => ({ profileId: t.profileId, url: t.url, title: t.title, pinned: !!t.pinned, favicon: t.favicon }))
      const json = JSON.stringify(tabs)
      if (json === last) return
      last = json
      window.socialite.saveBrowserSession(tabs)
    }, 800)
  })
}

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

const RECENT_KEY = 'socialite.recentNetworks'

function loadRecent(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]')
    return Array.isArray(saved) ? saved.filter((x): x is string => typeof x === 'string').slice(0, 60) : []
  } catch {
    return []
  }
}

function saveRecent(ids: string[]): void {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(ids.slice(0, 60)))
  } catch {
    /* sin almacenamiento: solo se recuerda durante esta sesión */
  }
}

// Abre una red aunque sea de otro perfil, cambiando a él.
export async function openInstance(profileId: string, instanceId: string): Promise<void> {
  if (profileId !== useStore.getState().state.settings.activeProfileId) await window.socialite.setActiveProfile(profileId)
  useStore.getState().setActiveInstance(instanceId)
}

// En una ventana privada no hay redes de vista nativa (Gmail, Outlook): su vista no admite
// una sesión en memoria. Se cachea por perfil para no devolver un objeto nuevo cada vez.
const privateProfiles = new WeakMap<Profile, Profile>()
function forPrivateWindow(p: Profile): Profile {
  let view = privateProfiles.get(p)
  if (!view) {
    view = { ...p, services: p.services.filter((s) => getCatalogEntry(s.catalogId)?.embedMode !== 'native') }
    privateProfiles.set(p, view)
  }
  return view
}

export function activeProfile(state: AppState) {
  // Una ventana privada se queda en el perfil desde el que se abrió.
  const id = PRIVATE_WINDOW_PROFILE ?? state.settings.activeProfileId
  const found = state.profiles.find((p) => p.id === id) ?? state.profiles[0] ?? null
  return found && isPrivateWindow ? forPrivateWindow(found) : found
}

export function useActiveProfile() {
  return useStore((s) => activeProfile(s.state))
}
