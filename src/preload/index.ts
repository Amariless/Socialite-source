import { contextBridge, ipcRenderer } from 'electron'
import type { AppState, Profile, ServiceInstance, InstalledExtension, DetectedExtension, DetectedBrowser, CatalogService, UpdateStatus, StorageUsage } from '../shared/types'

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

  openExternal: (url: string) => ipcRenderer.invoke('shell:open-external', url),
  onOpenBrowserTab: (cb: (url: string) => void): (() => void) => {
    const listener = (_e: Electron.IpcRendererEvent, url: string): void => cb(url)
    ipcRenderer.on('browser:open-tab', listener)
    return () => ipcRenderer.removeListener('browser:open-tab', listener)
  },
  onShortcut: (cb: (action: string) => void): (() => void) => {
    const listener = (_e: Electron.IpcRendererEvent, action: string): void => cb(action)
    ipcRenderer.on('shortcut:action', listener)
    return () => ipcRenderer.removeListener('shortcut:action', listener)
  },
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
  removeExtension: (id: string) => ipcRenderer.invoke('extensions:remove', id),
  toggleExtension: (id: string, enabled: boolean) => ipcRenderer.invoke('extensions:toggle', id, enabled),

  detectInstalledBrowsers: (): Promise<DetectedBrowser[]> => ipcRenderer.invoke('browser:detect-installed'),
  pickCustomBrowser: (): Promise<string | null> => ipcRenderer.invoke('browser:pick-custom'),
  getUpdateStatus: (): Promise<UpdateStatus> => ipcRenderer.invoke('update:get-status'),
  checkForUpdates: (): Promise<void> => ipcRenderer.invoke('update:check'),
  downloadUpdate: (): Promise<void> => ipcRenderer.invoke('update:download'),
  installUpdate: (): Promise<void> => ipcRenderer.invoke('update:install'),
  onUpdateStatus: (cb: (status: UpdateStatus) => void): (() => void) => {
    const listener = (_e: Electron.IpcRendererEvent, status: UpdateStatus): void => cb(status)
    ipcRenderer.on('update:status', listener)
    return () => ipcRenderer.removeListener('update:status', listener)
  },
  getAppVersion: (): Promise<string> => ipcRenderer.invoke('app:get-version'),
  getStorageUsage: (): Promise<StorageUsage> => ipcRenderer.invoke('storage:usage'),
  // Sin argumentos vacía la caché de todas las redes; con una red, solo la de esa.
  clearCache: (target?: { profileId: string; instanceId: string }): Promise<void> => ipcRenderer.invoke('storage:clear', target),
  loginWithExternalBrowser: (profileId: string, url: string) => ipcRenderer.send('service:login-external-browser', profileId, url)
}

contextBridge.exposeInMainWorld('socialite', api)

export type SocialiteApi = typeof api
