import { contextBridge, ipcRenderer } from 'electron'
import type { AppState, Profile, ServiceInstance, InstalledExtension, DetectedExtension } from '../shared/types'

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
  reloadNativeView: (instanceId: string) => ipcRenderer.send('nativeview:reload', instanceId),
  destroyNativeView: (instanceId: string) => ipcRenderer.send('nativeview:destroy', instanceId),
  onNativeViewUnread: (cb: (instanceId: string, count: number) => void): (() => void) => {
    const listener = (_e: Electron.IpcRendererEvent, instanceId: string, count: number): void => cb(instanceId, count)
    ipcRenderer.on('nativeview:unread-changed', listener)
    return () => ipcRenderer.removeListener('nativeview:unread-changed', listener)
  },

  isDndActive: (): Promise<boolean> => ipcRenderer.invoke('dnd:is-active'),
  reportUnread: (instanceId: string, count: number) => ipcRenderer.send('unread:update', instanceId, count),

  openExternal: (url: string) => ipcRenderer.invoke('shell:open-external', url),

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

  getCatalog: () => ipcRenderer.invoke('catalog:get'),

  listExtensions: (): Promise<InstalledExtension[]> => ipcRenderer.invoke('extensions:list'),
  scanExtensions: (): Promise<DetectedExtension[]> => ipcRenderer.invoke('extensions:scan'),
  addDetectedExtension: (detected: DetectedExtension): Promise<InstalledExtension> => ipcRenderer.invoke('extensions:add-detected', detected),
  addUnpackedExtension: (): Promise<InstalledExtension | null> => ipcRenderer.invoke('extensions:add-unpacked'),
  addXpiExtension: (): Promise<InstalledExtension | null> => ipcRenderer.invoke('extensions:add-xpi'),
  removeExtension: (id: string) => ipcRenderer.invoke('extensions:remove', id),
  toggleExtension: (id: string, enabled: boolean) => ipcRenderer.invoke('extensions:toggle', id, enabled)
}

contextBridge.exposeInMainWorld('socialite', api)

export type SocialiteApi = typeof api
