import { contextBridge, ipcRenderer } from 'electron'
import type { Bookmark, HistoryEntry, DownloadItem, Suggestion, SessionTab } from '../shared/browser'
import type { AppState, Profile, ServiceInstance, InstalledExtension, DetectedExtension, ExtensionScope, DetectedBrowser, CatalogService, UpdateStatus, StorageUsage, ZoomAction, ZoomState, ZoomTarget } from '../shared/types'
import type { ResourceReport } from '../shared/types'

const api = {
  getState: (): Promise<AppState> => ipcRenderer.invoke('app:get-state'),
  onStateChanged: (cb: (state: AppState) => void): (() => void) => {
    const listener = (_e: Electron.IpcRendererEvent, state: AppState): void => cb(state)
    ipcRenderer.on('state:changed', listener)
    return () => ipcRenderer.removeListener('state:changed', listener)
  },

  updateSettings: (patch: Partial<AppState['settings']>) => ipcRenderer.invoke('app:update-settings', patch),

  addProfile: (data: { name: string; icon: string; color: string }): Promise<Profile> => ipcRenderer.invoke('profile:add', data),
  updateProfile: (id: string, patch: Partial<Profile>) => ipcRenderer.invoke('profile:update', id, patch),
  deleteProfile: (id: string) => ipcRenderer.invoke('profile:delete', id),
  reorderProfiles: (orderedIds: string[]) => ipcRenderer.invoke('profile:reorder', orderedIds),
  setActiveProfile: (id: string) => ipcRenderer.invoke('profile:set-active', id),

  addService: (profileId: string, catalogId: string): Promise<ServiceInstance> => ipcRenderer.invoke('service:add', profileId, catalogId),
  removeService: (profileId: string, instanceId: string) => ipcRenderer.invoke('service:remove', profileId, instanceId),
  updateService: (profileId: string, instanceId: string, patch: Partial<ServiceInstance>) => ipcRenderer.invoke('service:update', profileId, instanceId, patch),
  reorderServices: (profileId: string, orderedInstanceIds: string[]) => ipcRenderer.invoke('service:reorder', profileId, orderedInstanceIds),
  clearServiceData: (profileId: string, instanceId: string, homeUrl: string) => ipcRenderer.invoke('service:clear-data', profileId, instanceId, homeUrl),
  onServiceDataCleared: (cb: (instanceId: string, homeUrl: string) => void): (() => void) => {
    const listener = (_e: Electron.IpcRendererEvent, instanceId: string, homeUrl: string): void => cb(instanceId, homeUrl)
    ipcRenderer.on('service:data-cleared', listener)
    return () => ipcRenderer.removeListener('service:data-cleared', listener)
  },

  registerPartition: (profileId: string, instanceId: string): Promise<string> => ipcRenderer.invoke('webview:register-partition', profileId, instanceId),
  getWebviewPreloadPath: (): Promise<string> => ipcRenderer.invoke('webview:get-preload-path'),

  createNativeView: (profileId: string, instanceId: string, url: string) => ipcRenderer.invoke('nativeview:create', profileId, instanceId, url),
  setNativeViewBounds: (instanceId: string, bounds: { x: number; y: number; width: number; height: number }) =>
    ipcRenderer.send('nativeview:set-bounds', instanceId, bounds),
  setNativeViewVisible: (instanceId: string, visible: boolean) => ipcRenderer.send('nativeview:set-visible', instanceId, visible),
  navigateNativeView: (instanceId: string, dir: 'back' | 'forward') => ipcRenderer.send('nativeview:nav', instanceId, dir),
  reloadNativeView: (instanceId: string) => ipcRenderer.send('nativeview:reload', instanceId),
  destroyNativeView: (instanceId: string) => ipcRenderer.send('nativeview:destroy', instanceId),
  onNativeViewUnread: (cb: (instanceId: string, count: number) => void): (() => void) => {
    const listener = (_e: Electron.IpcRendererEvent, instanceId: string, count: number): void => cb(instanceId, count)
    ipcRenderer.on('nativeview:unread-changed', listener)
    return () => ipcRenderer.removeListener('nativeview:unread-changed', listener)
  },

  reportUnread: (instanceId: string, count: number) => ipcRenderer.send('unread:update', instanceId, count),

  changeZoom: (target: ZoomTarget, action: ZoomAction) => ipcRenderer.send('zoom:change', target, action),
  onZoomChanged: (cb: (state: ZoomState) => void): (() => void) => {
    const listener = (_e: Electron.IpcRendererEvent, state: ZoomState): void => cb(state)
    ipcRenderer.on('zoom:changed', listener)
    return () => ipcRenderer.removeListener('zoom:changed', listener)
  },

  openExternal: (url: string) => ipcRenderer.invoke('shell:open-external', url),
  onOpenBrowserTab: (cb: (url: string, isPrivate: boolean, profileId?: string, background?: boolean) => void): (() => void) => {
    const listener = (_e: Electron.IpcRendererEvent, url: string, isPrivate?: boolean, profileId?: string, background?: boolean): void =>
      cb(url, isPrivate === true, profileId, background === true)
    ipcRenderer.on('browser:open-tab', listener)
    return () => ipcRenderer.removeListener('browser:open-tab', listener)
  },
  onShortcut: (cb: (action: string) => void): (() => void) => {
    const listener = (_e: Electron.IpcRendererEvent, action: string): void => cb(action)
    ipcRenderer.on('shortcut:action', listener)
    return () => ipcRenderer.removeListener('shortcut:action', listener)
  },
  // Mientras se graba un atajo en Ajustes, el proceso principal no intercepta teclas.
  setShortcutsPaused: (paused: boolean) => ipcRenderer.send('shortcut:pause', paused),
  // Dirección del enlace sobre el que está el ratón en una página ('' al salir).
  onLinkHover: (cb: (url: string) => void): (() => void) => {
    const listener = (_e: Electron.IpcRendererEvent, url: string): void => cb(url)
    ipcRenderer.on('link:hover', listener)
    return () => ipcRenderer.removeListener('link:hover', listener)
  },
  getMetrics: (): Promise<ResourceReport> => ipcRenderer.invoke('metrics:get'),
  openBackupFolder: (): Promise<void> => ipcRenderer.invoke('backup:open-folder'),
  onRequestServiceFocus: (cb: (profileId: string, instanceId: string) => void): (() => void) => {
    const listener = (_e: Electron.IpcRendererEvent, profileId: string, instanceId: string): void => cb(profileId, instanceId)
    ipcRenderer.on('service:request-focus', listener)
    return () => ipcRenderer.removeListener('service:request-focus', listener)
  },

  minimize: () => ipcRenderer.send('window:minimize'),
  toggleMaximize: () => ipcRenderer.send('window:toggle-maximize'),
  closeWindow: () => ipcRenderer.send('window:close'),
  quit: () => ipcRenderer.send('app:quit'),
  isMaximized: (): Promise<boolean> => ipcRenderer.invoke('window:is-maximized'),
  onMaximizedChanged: (cb: (maximized: boolean) => void): (() => void) => {
    const listener = (_e: Electron.IpcRendererEvent, maximized: boolean): void => cb(maximized)
    ipcRenderer.on('window:maximized-changed', listener)
    return () => ipcRenderer.removeListener('window:maximized-changed', listener)
  },

  exportConfig: (): Promise<string | null> => ipcRenderer.invoke('app:export-config'),
  importConfig: (): Promise<boolean> => ipcRenderer.invoke('app:import-config'),

  getServiceIcons: (): Promise<Record<string, string>> => ipcRenderer.invoke('icons:get-all'),
  onServiceIconsChanged: (cb: () => void): (() => void) => {
    const listener = (): void => cb()
    ipcRenderer.on('icons:changed', listener)
    return () => ipcRenderer.removeListener('icons:changed', listener)
  },
  getCatalog: () => ipcRenderer.invoke('catalog:get'),
  addCustomService: (data: { name: string; url: string }): Promise<CatalogService> => ipcRenderer.invoke('customService:add', data),
  removeCustomService: (catalogId: string): Promise<void> => ipcRenderer.invoke('customService:remove', catalogId),

  listExtensions: (): Promise<InstalledExtension[]> => ipcRenderer.invoke('extensions:list'),
  scanExtensions: (): Promise<DetectedExtension[]> => ipcRenderer.invoke('extensions:scan'),
  addDetectedExtension: (detected: DetectedExtension): Promise<InstalledExtension> => ipcRenderer.invoke('extensions:add-detected', detected),
  addUnpackedExtension: (): Promise<InstalledExtension | null> => ipcRenderer.invoke('extensions:add-unpacked'),
  addXpiExtension: (): Promise<InstalledExtension | null> => ipcRenderer.invoke('extensions:add-xpi'),
  addStoreExtension: (input: string): Promise<InstalledExtension> => ipcRenderer.invoke('extensions:add-store', input),
  openPrivateWindow: (profileId: string, url?: string): Promise<void> => ipcRenderer.invoke('window:open-private', profileId, url),
  setExtensionScope: (id: string, scope: ExtensionScope): Promise<void> => ipcRenderer.invoke('extensions:set-scope', id, scope),
  removeExtension: (id: string) => ipcRenderer.invoke('extensions:remove', id),
  toggleExtension: (id: string, enabled: boolean) => ipcRenderer.invoke('extensions:toggle', id, enabled),

  detectInstalledBrowsers: (): Promise<DetectedBrowser[]> => ipcRenderer.invoke('browser:detect-installed'),
  pickCustomBrowser: (): Promise<string | null> => ipcRenderer.invoke('browser:pick-custom'),
  getUpdateStatus: (): Promise<UpdateStatus> => ipcRenderer.invoke('update:get-status'),
  checkForUpdates: (): Promise<void> => ipcRenderer.invoke('update:check'),
  downloadUpdate: (): Promise<void> => ipcRenderer.invoke('update:download'),
  installUpdate: (): Promise<void> => ipcRenderer.invoke('update:install'),
  applyUpdate: (): Promise<void> => ipcRenderer.invoke('update:apply'),
  onUpdateStatus: (cb: (status: UpdateStatus) => void): (() => void) => {
    const listener = (_e: Electron.IpcRendererEvent, status: UpdateStatus): void => cb(status)
    ipcRenderer.on('update:status', listener)
    return () => ipcRenderer.removeListener('update:status', listener)
  },
  getAppVersion: (): Promise<string> => ipcRenderer.invoke('app:get-version'),
  getStorageUsage: (): Promise<StorageUsage> => ipcRenderer.invoke('storage:usage'),
  // Sin argumentos vacía la caché de todas las redes; con una red, solo la de esa.
  clearCache: (target?: { profileId: string; instanceId: string }): Promise<void> => ipcRenderer.invoke('storage:clear', target),

  // --- Navegador ---
  platform: process.platform,
  getSystemColors: (): Promise<{ dark: boolean; window?: string; view?: string; text?: string; accent?: string }> => ipcRenderer.invoke('system-colors:get'),
  onSystemColorsChanged: (cb: () => void): (() => void) => {
    const listener = (): void => cb()
    ipcRenderer.on('system-colors:changed', listener)
    return () => ipcRenderer.removeListener('system-colors:changed', listener)
  },
  listSitePermissions: (): Promise<Record<string, 'allow' | 'deny'>> => ipcRenderer.invoke('permissions:list'),
  removeSitePermission: (origin: string): Promise<Record<string, 'allow' | 'deny'>> => ipcRenderer.invoke('permissions:remove', origin),
  // La ventana se abrió sin transparencia (no hay compositor): sin esquinas redondeadas.
  noCompositor: process.argv.includes('--socialite-no-compositor'),
  getBookmarks: (): Promise<Bookmark[]> => ipcRenderer.invoke('browser:bookmarks'),
  onBookmarksChanged: (cb: (bookmarks: Bookmark[]) => void): (() => void) => {
    const listener = (_e: Electron.IpcRendererEvent, bookmarks: Bookmark[]): void => cb(bookmarks)
    ipcRenderer.on('browser:bookmarks-changed', listener)
    return () => ipcRenderer.removeListener('browser:bookmarks-changed', listener)
  },
  addBookmark: (profileId: string, url: string, title: string, favicon?: string): Promise<Bookmark | null> =>
    ipcRenderer.invoke('browser:bookmark-add', profileId, url, title, favicon),
  updateBookmark: (id: string, patch: { title?: string; url?: string }): Promise<void> => ipcRenderer.invoke('browser:bookmark-update', id, patch),
  removeBookmark: (id: string): Promise<void> => ipcRenderer.invoke('browser:bookmark-remove', id),
  importBookmarks: (profileId: string): Promise<number> => ipcRenderer.invoke('browser:bookmarks-import', profileId),
  exportBookmarks: (profileId: string): Promise<boolean> => ipcRenderer.invoke('browser:bookmarks-export', profileId),
  recordVisit: (profileId: string, url: string, title: string) => ipcRenderer.send('browser:visit', profileId, url, title),
  recordVisitTitle: (profileId: string, url: string, title: string) => ipcRenderer.send('browser:visit-title', profileId, url, title),
  getHistory: (profileId: string, query: string, limit?: number, host?: string): Promise<HistoryEntry[]> => ipcRenderer.invoke('browser:history', profileId, query, limit, host),
  deleteHistory: (ids: string[]): Promise<HistoryEntry[]> => ipcRenderer.invoke('browser:history-delete', ids),
  deleteHistoryHost: (profileId: string, host: string): Promise<HistoryEntry[]> => ipcRenderer.invoke('browser:history-delete-host', profileId, host),
  restoreHistory: (profileId: string, entries: HistoryEntry[]): Promise<void> => ipcRenderer.invoke('browser:history-restore', profileId, entries),
  clearHistory: (profileId: string | null, since: number): Promise<number> => ipcRenderer.invoke('browser:history-clear', profileId, since),
  getTopSites: (profileId: string): Promise<HistoryEntry[]> => ipcRenderer.invoke('browser:top-sites', profileId),
  suggestLocal: (profileId: string, query: string): Promise<Suggestion[]> => ipcRenderer.invoke('browser:suggest-local', profileId, query),
  suggestRemote: (query: string): Promise<string[]> => ipcRenderer.invoke('browser:suggest-remote', query),
  getBrowserSession: (): Promise<SessionTab[]> => ipcRenderer.invoke('browser:session-get'),
  saveBrowserSession: (tabs: SessionTab[]) => ipcRenderer.send('browser:session-save', tabs),
  // Pestañas que se duermen: su historial se guarda al descargarlas y se devuelve al despertar.
  rememberTabHistory: (tabId: string, webContentsId: number): Promise<boolean> => ipcRenderer.invoke('tab:remember', tabId, webContentsId),
  forgetTabHistory: (tabId: string) => ipcRenderer.send('tab:forget', tabId),
  setBrowserViewActive: (active: boolean) => ipcRenderer.send('browser:view-active', active),
  endPrivateSession: (profileId: string): Promise<void> => ipcRenderer.invoke('browser:end-private', profileId),
  clearBrowserSiteData: (): Promise<void> => ipcRenderer.invoke('browser:clear-site-data'),

  getShortcuts: (): Promise<Bookmark[]> => ipcRenderer.invoke('browser:shortcuts'),
  onShortcutsChanged: (cb: (shortcuts: Bookmark[]) => void): (() => void) => {
    const listener = (_e: Electron.IpcRendererEvent, shortcuts: Bookmark[]): void => cb(shortcuts)
    ipcRenderer.on('browser:shortcuts-changed', listener)
    return () => ipcRenderer.removeListener('browser:shortcuts-changed', listener)
  },
  addShortcut: (profileId: string, url: string, title: string, favicon?: string): Promise<Bookmark | null> =>
    ipcRenderer.invoke('browser:shortcut-add', profileId, url, title, favicon),
  updateShortcut: (id: string, patch: { title?: string; url?: string }): Promise<void> => ipcRenderer.invoke('browser:shortcut-update', id, patch),
  removeShortcut: (id: string): Promise<void> => ipcRenderer.invoke('browser:shortcut-remove', id),
  moveShortcut: (id: string, targetId: string): Promise<void> => ipcRenderer.invoke('browser:shortcut-move', id, targetId),
  recordFavicon: (pageUrl: string, icon: string) => ipcRenderer.send('browser:favicon', pageUrl, icon),
  getFavicons: (): Promise<Record<string, string>> => ipcRenderer.invoke('browser:favicons'),
  getNewTabBackground: (): Promise<string | null> => ipcRenderer.invoke('newtab:get-background'),
  pickNewTabBackground: (): Promise<string | null> => ipcRenderer.invoke('newtab:pick-background'),
  removeNewTabBackground: (): Promise<void> => ipcRenderer.invoke('newtab:remove-background'),

  getDownloads: (): Promise<DownloadItem[]> => ipcRenderer.invoke('downloads:list'),
  onDownloadsChanged: (cb: (items: DownloadItem[]) => void): (() => void) => {
    const listener = (_e: Electron.IpcRendererEvent, items: DownloadItem[]): void => cb(items)
    ipcRenderer.on('downloads:changed', listener)
    return () => ipcRenderer.removeListener('downloads:changed', listener)
  },
  openDownload: (id: string): Promise<void> => ipcRenderer.invoke('downloads:open', id),
  showDownload: (id: string): Promise<void> => ipcRenderer.invoke('downloads:show', id),
  cancelDownload: (id: string): Promise<void> => ipcRenderer.invoke('downloads:cancel', id),
  removeDownload: (id: string): Promise<void> => ipcRenderer.invoke('downloads:remove', id),
  clearDownloads: (): Promise<void> => ipcRenderer.invoke('downloads:clear'),
  pickDownloadFolder: (): Promise<string | null> => ipcRenderer.invoke('downloads:pick-folder'),

  loginWithExternalBrowser: (profileId: string, url: string) => ipcRenderer.send('service:login-external-browser', profileId, url)
}

contextBridge.exposeInMainWorld('socialite', api)

export type SocialiteApi = typeof api
