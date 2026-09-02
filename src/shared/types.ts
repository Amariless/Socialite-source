export type NotifSupport = 'good' | 'partial' | 'none'

export interface CatalogService {
  id: string
  name: string
  url: string
  domain: string
  category: string
  color: string
  notifSupport: NotifSupport
  notes?: string
  // 'native' = se embebe con WebContentsView (una vista de verdad, no la etiqueta
  // <webview>) en vez del mecanismo normal. Se usa solo para servicios como Gmail u
  // Outlook, cuyo inicio de sesión bloquea a propósito cualquier <webview>.
  embedMode?: 'webview' | 'native'
}

export interface ServiceInstance {
  instanceId: string
  catalogId: string
  customName?: string
  notificationsEnabled: boolean
  order: number
  muted?: boolean
}

export interface Profile {
  id: string
  name: string
  icon: string
  color: string
  services: ServiceInstance[]
}

export interface DndSchedule {
  enabled: boolean
  start: string
  end: string
}

export interface AppSettings {
  theme: 'system' | 'light' | 'dark'
  startAtLogin: boolean
  minimizeToTray: boolean
  closeToTray: boolean
  globalNotifications: boolean
  soundEnabled: boolean
  blockTrackers: boolean
  spellcheck: boolean
  dnd: DndSchedule
  activeProfileId: string | null
  sidebarWidth: number
  sidebarCollapsed: boolean
}

export interface InstalledExtension {
  id: string
  name: string
  version: string
  path: string
  enabled: boolean
  iconPath?: string
  sourceBrowser?: string
}

export interface AppState {
  profiles: Profile[]
  settings: AppSettings
  extensions: InstalledExtension[]
  version: number
}

export interface DetectedExtension {
  id: string
  name: string
  version: string
  path: string
  iconPath?: string
  sourceBrowser: string
  alreadyAdded: boolean
}

export interface UnreadUpdatePayload {
  instanceId: string
  count: number
}

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'system',
  startAtLogin: false,
  minimizeToTray: true,
  closeToTray: true,
  globalNotifications: true,
  soundEnabled: true,
  blockTrackers: true,
  spellcheck: true,
  dnd: { enabled: false, start: '22:00', end: '08:00' },
  activeProfileId: null,
  sidebarWidth: 256,
  sidebarCollapsed: false
}
