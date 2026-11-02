import type { LangSetting } from './i18n'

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

export type DarkMode = 'off' | 'auto' | 'force'

export interface ServiceInstance {
  instanceId: string
  catalogId: string
  customName?: string
  notificationsEnabled: boolean
  order: number
  muted?: boolean
  // "Mantener siempre activa": se carga sola en segundo plano al abrir Socialite (para que
  // sus notificaciones lleguen sin abrirla) y nunca se hiberna. Sin marcar, la red no se
  // carga hasta que la abras tú.
  keepAlive?: boolean
  // Modo oscuro de esta red (ver main/darkMode.ts). Sin definir = desactivado.
  darkMode?: DarkMode
}

export interface Profile {
  id: string
  name: string
  // El perfil lleva el nombre por defecto ("Personal") y nadie lo cambió: se muestra
  // traducido al idioma de la interfaz en vez del texto guardado.
  defaultName?: boolean
  icon: string
  color: string
  services: ServiceInstance[]
}

export interface DndSchedule {
  enabled: boolean
  start: string
  end: string
  // Días de la semana en que aplica (0 = domingo … 6 = sábado). En un horario que cruza
  // la medianoche cuenta el día en que empieza.
  days: number[]
}

export interface AppSettings {
  theme: 'system' | 'light' | 'dark'
  // Idioma de la interfaz ('auto' = el del sistema).
  language: LangSetting
  // Al arrancar se vacía la caché de cada red que pase de este tamaño (MB). 0 = sin límite.
  cacheLimitMB: number
  startAtLogin: boolean
  minimizeToTray: boolean
  closeToTray: boolean
  globalNotifications: boolean
  // Si es true, una red que pide el foco (clic en una notificación) trae la ventana al
  // primer plano. Apagado por defecto: algunas webs piden el foco solas y la ventana
  // saltaba encima de otras apps/juegos.
  focusOnNotificationClick: boolean
  soundEnabled: boolean
  blockTrackers: boolean
  spellcheck: boolean
  dnd: DndSchedule
  // Modo concentración: silencio total hasta esta marca de tiempo (ms). 0 = apagado.
  focusUntil: number
  // Minutos sin usar tras los que se descarga una red que no necesita estar viva
  // (sin notificaciones, sin audio, sin mensajes sin leer). 0 = nunca.
  hibernateAfterMinutes: number
  // Modo oscuro para las pestañas de navegador (las redes tienen el suyo).
  browserDarkMode: DarkMode
  activeProfileId: string | null
  sidebarWidth: number
  sidebarCollapsed: boolean
  // Ruta al ejecutable de un navegador Chromium real (Chrome/Brave/Edge/Chromium/
  // Vivaldi/Opera) para iniciar sesión en cosas como Google, que bloquean el login
  // dentro de navegadores embebidos como Electron. Vacío = usar el primero que se
  // detecte automáticamente.
  externalBrowserPath: string
}

// Un navegador Chromium real detectado en el sistema (Brave, Chrome, Edge...), para
// las ventanas "modo app" de inicio de sesión — ver main/browserDetect.ts.
export interface DetectedBrowser {
  id: string
  name: string
  path: string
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
  // Sitios que el usuario agregó a mano (no están en el catálogo curado) — ver
  // "Añadir sitio personalizado" en AddServiceModal. Se comportan igual que cualquier
  // otra red del catálogo oficial una vez agregados a un perfil.
  customServices: CatalogService[]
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
  language: 'auto',
  cacheLimitMB: 500,
  startAtLogin: false,
  minimizeToTray: true,
  closeToTray: true,
  globalNotifications: true,
  focusOnNotificationClick: false,
  soundEnabled: true,
  blockTrackers: true,
  spellcheck: true,
  dnd: { enabled: false, start: '22:00', end: '08:00', days: [0, 1, 2, 3, 4, 5, 6] },
  focusUntil: 0,
  hibernateAfterMinutes: 30,
  browserDarkMode: 'off',
  activeProfileId: null,
  sidebarWidth: 256,
  sidebarCollapsed: false,
  externalBrowserPath: ''
}

// instanceId sintético que comparten todas las pestañas de navegador libres de un
// perfil (no son un servicio real del catálogo). Se usa tanto en el proceso
// principal (para saber que ese partition NO es de confianza y no auto-conceder
// cámara/micrófono) como en el renderer (para registrar su partición).
export const BROWSER_TAB_INSTANCE_ID = '__browser__'

// Estado del actualizador (ver main/updater.ts), tal cual lo ve la interfaz.
export type UpdateStatus =
  | { state: 'idle' }
  | { state: 'unsupported'; reason: string }
  | { state: 'checking' }
  | { state: 'none' }
  | { state: 'available'; version: string; notes?: string }
  | { state: 'downloading'; version: string; percent: number }
  | { state: 'downloaded'; version: string }
  | { state: 'error'; message: string }

// Espacio en disco de los datos de Chromium de Socialite (ver main/storage.ts), en bytes.
export interface StorageUsage {
  cache: number
  codeCache: number
  offline: number
  // Cookies, almacenamiento local, bases de datos: lo que mantiene tus sesiones.
  sessions: number
  total: number
}
