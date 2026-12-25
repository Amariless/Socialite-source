import type { LangSetting } from './i18n'
import type { SearchEngineId } from './browser'
import type { CustomShortcuts } from './shortcuts'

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
  // Dormirla al dejar de usarla aunque tenga avisos (mientras duerme no llegan).
  sleepWhenIdle?: boolean
  // Modo oscuro de esta red (ver main/darkMode.ts). Sin definir = desactivado.
  darkMode?: DarkMode
  // Estilos propios (CSS) que se añaden a la página de esta red.
  customCss?: string
  // Grupo de la barra lateral (solo ordena; las sesiones no se tocan).
  group?: string
}

// Cuánta memoria y procesador gasta cada red y cada pestaña (Ajustes → Rendimiento).
export interface ResourceItem {
  wcId: number
  kind: 'service' | 'tab'
  profileId: string
  instanceId: string
  memoryMB: number
  cpu: number
}

export interface ResourceReport {
  items: ResourceItem[]
  totalMB: number
  // Lo que no es una página: la interfaz, la GPU, los servicios de red…
  otherMB: number
}

export const MAX_CUSTOM_CSS = 20_000
export const MAX_GROUP_NAME = 40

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
  theme: 'system' | 'light' | 'dark' | 'colors'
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
  // Pestañas del navegador sin mirar durante estos minutos: se descargan (0 = nunca).
  tabSleepMinutes: number
  // Atajos cambiados por el usuario (ver shared/shortcuts.ts).
  shortcuts: CustomShortcuts
  // La ventana se queda por encima de las demás.
  alwaysOnTop: boolean
  // Copia diaria de la configuración (perfiles, redes y ajustes; no las sesiones).
  autoBackup: boolean
  // Modo oscuro para las pestañas de navegador (las redes tienen el suyo).
  browserDarkMode: DarkMode
  // Zoom de las páginas del navegador que no tengan uno propio (1 = 100 %).
  defaultZoom: number
  activeProfileId: string | null
  sidebarWidth: number
  sidebarCollapsed: boolean
  // Ruta al ejecutable de un navegador Chromium real (Chrome/Brave/Edge/Chromium/
  // Vivaldi/Opera) para iniciar sesión en cosas como Google, que bloquean el login
  // dentro de navegadores embebidos como Electron. Vacío = usar el primero que se
  // detecte automáticamente.
  externalBrowserPath: string
  // Buscador de la barra de dirección. `customSearchUrl` lleva %s donde va la búsqueda.
  searchEngine: SearchEngineId
  customSearchUrl: string
  // Sugerencias de búsqueda mientras escribes (se consultan al buscador elegido).
  searchSuggestions: boolean
  showBookmarksBar: boolean
  saveHistory: boolean
  // Qué hacer con las pestañas al abrir Socialite.
  startupTabs: 'blank' | 'restore'
  // Preguntar dónde guardar cada descarga; si no, van a `downloadFolder` (vacío = Descargas).
  askDownloadLocation: boolean
  downloadFolder: string
  // Pestaña nueva: 'default' (el color de la app), 'image' (la que elige el usuario) o un
  // color #rrggbb.
  newTabBg: string
  newTabClock: boolean
  newTabFrequent: boolean
  // La bienvenida del primer arranque ya se hizo (o se saltó). Quien ya usaba Socialite
  // antes de que existiera no la ve: ver migrate() en main/store.ts.
  welcomeDone: boolean
}

// Un navegador Chromium real detectado en el sistema (Brave, Chrome, Edge...), para
// las ventanas "modo app" de inicio de sesión — ver main/browserDetect.ts.
export interface DetectedBrowser {
  id: string
  name: string
  path: string
}

// Dónde se usa una extensión: en todas las redes, solo en unas, o en todas menos unas.
// Las claves son ids del catálogo (p. ej. "instagram") o BROWSER_TAB_INSTANCE_ID para
// las pestañas del navegador.
export type ExtensionScopeMode = 'all' | 'only' | 'except'
export interface ExtensionScope {
  mode: ExtensionScopeMode
  services: string[]
}

export interface InstalledExtension {
  id: string
  name: string
  version: string
  path: string
  enabled: boolean
  iconPath?: string
  sourceBrowser?: string
  scope?: ExtensionScope
}

export interface AppState {
  profiles: Profile[]
  settings: AppSettings
  extensions: InstalledExtension[]
  // Sitios que el usuario agregó a mano (no están en el catálogo curado) — ver
  // "Añadir sitio personalizado" en AddServiceModal. Se comportan igual que cualquier
  // otra red del catálogo oficial una vez agregados a un perfil.
  customServices: CatalogService[]
  // Cámara y micrófono en las pestañas del navegador: decisión recordada por origen.
  sitePermissions?: Record<string, 'allow' | 'deny'>
  version: number
  // Redes quitadas (`perfil__red`): solo sus carpetas de sesión se pueden borrar al arrancar.
  removedPartitions?: string[]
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
  tabSleepMinutes: 30,
  shortcuts: {},
  alwaysOnTop: false,
  autoBackup: true,
  browserDarkMode: 'off',
  defaultZoom: 1,
  activeProfileId: null,
  sidebarWidth: 256,
  sidebarCollapsed: false,
  externalBrowserPath: '',
  searchEngine: 'google',
  customSearchUrl: '',
  searchSuggestions: true,
  showBookmarksBar: true,
  saveHistory: true,
  startupTabs: 'blank',
  askDownloadLocation: false,
  downloadFolder: '',
  newTabBg: 'default',
  newTabClock: true,
  newTabFrequent: true,
  welcomeDone: false
}

// instanceId sintético que comparten todas las pestañas de navegador libres de un
// perfil (no son un servicio real del catálogo). Se usa tanto en el proceso
// principal (para saber que ese partition NO es de confianza y no auto-conceder
// cámara/micrófono) como en el renderer (para registrar su partición).
export const BROWSER_TAB_INSTANCE_ID = '__browser__'
// Igual, para las pestañas privadas: sesión solo en memoria que se descarta al cerrar la última.
export const PRIVATE_TAB_INSTANCE_ID = '__private__'
// Marca que recibe el preload de las pestañas de navegador (las redes no la llevan).
export const BROWSER_TAB_ARG = '--socialite-browser-tab'

export type ZoomAction = 'in' | 'out' | 'reset'
// Qué página ampliar: una pestaña o red por su identificador de contenido, o una vista
// nativa por su red.
export interface ZoomTarget {
  wcId?: number
  instanceId?: string
}
export interface ZoomState {
  wcId: number
  instanceId?: string
  factor: number
  // El zoom que tendría sin tocarlo: el indicador solo se enseña si difiere.
  base: number
  // Lo ha cambiado el usuario ahora mismo (y no solo cargado una página).
  user: boolean
}

export function isFreeBrowserInstance(instanceId: string): boolean {
  return instanceId === BROWSER_TAB_INSTANCE_ID || instanceId === PRIVATE_TAB_INSTANCE_ID
}

// Estado del actualizador (ver main/updater.ts), tal cual lo ve la interfaz.
export type UpdateStatus =
  | { state: 'idle' }
  | { state: 'unsupported'; reason: string }
  | { state: 'checking' }
  | { state: 'none' }
  | { state: 'available'; version: string; needsPassword: boolean }
  | { state: 'downloading'; version: string; percent: number }
  // problem: por qué sigue sin instalarse (contraseña cancelada, descargas en marcha…).
  | { state: 'downloaded'; version: string; problem?: string }
  | { state: 'installing'; version: string }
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
