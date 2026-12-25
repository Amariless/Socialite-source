import { app, BrowserWindow, Tray, Menu, ipcMain, session, shell, dialog, nativeImage, globalShortcut, nativeTheme, desktopCapturer, Notification, screen } from 'electron'
import type { Session } from 'electron'
import { join } from 'path'
import { pathToFileURL } from 'url'
import { readFileSync, writeFileSync } from 'fs'
import { rm } from 'fs/promises'
import { is } from './is'
import store, { configRecovery, ensureActiveProfile } from './store'
import { isTrackerUrl } from './trackerBlocklist'
import { CATALOG, getCatalogEntry, registerCustomCatalog } from '../shared/catalog'
import type { AppState, Profile, ServiceInstance, DetectedExtension, CatalogService, ExtensionScope } from '../shared/types'
import { BROWSER_TAB_ARG, BROWSER_TAB_INSTANCE_ID, MAX_CUSTOM_CSS, MAX_GROUP_NAME, PRIVATE_TAB_INSTANCE_ID, isFreeBrowserInstance } from '../shared/types'
import * as browserData from './browserData'
import * as downloads from './downloads'
import { remoteSuggestions } from './suggest'
import { NEWTAB_IMAGE_EXTS, NEWTAB_IMAGE_MAX_BYTES, isRecordableUrl } from '../shared/browser'
import { nanoid } from 'nanoid'
import * as badge from './badge'
import * as extensions from './extensions'
import * as nativeViews from './nativeViews'
import { attachContextMenu } from './contextMenu'
import { attachZoom, changeZoom, onZoomChanged, reapplyZoom } from './zoom'
import { detectInstalledBrowsers } from './browserDetect'
import * as updater from './updater'
import { popupKind, safeHttpUrl } from './urls'
import { browserShortcutFromInput, setCustomShortcuts, setShortcutsPaused } from './shortcuts'
import { sanitizedUserAgent } from './userAgent'
import { getSettings } from './settings'
import { isWithinDnd } from './dnd'
import { ensureServiceIcon, getAllServiceIcons, migrateInlineCustomIcons, onServiceIconsChanged, syncServiceIcons } from './serviceIcons'
import { launchAppModeBrowser } from './externalBrowser'
import { anotherInstanceIsAlive, writeOwnPidFile, removeOwnPidFile } from './singleInstance'
import { sanitizeSettingsPatch, setPickedBrowserPath } from './settingsPatch'
import { initDarkMode, reapplyAllDarkModes } from './darkMode'
import { tr } from './i18n'
import { clearCaches, getStorageUsage, startupCleanup } from './storage'
import { loadWindowState, sizedForScreen, trackWindowState } from './windowState'
import { applyAutostart, HIDDEN_ARG } from './autostart'
import { installCrashLogging, logError } from './log'
import { X11_ARG, needsX11Restart } from './x11'
import { hasCompositor } from './compositor'
import { getSystemColors, watchSystemColors } from './systemColors'
import { hookTabWake, registerTabSleepIpc } from './tabSleep'
import { initCustomCss, refreshCustomCss, trackCustomCss } from './customCss'
import { backupDir, openBackupFolder, startBackups } from './backups'
import { collectMetrics } from './metrics'
import { spawn } from 'child_process'

const UPDATE_ARG = '--update'

let mainWindow: BrowserWindow | null = null

// Ventanas privadas: la misma interfaz, fija en un perfil, con sesiones en memoria que se
// borran al cerrarlas. Se guarda qué sesiones abrió cada una para vaciarlas al cerrar.
const privateWindows = new Map<number, { profileId: string; partitions: Set<string> }>()
// La interfaz a la que pertenece un contenido: él mismo, o la ventana que aloja su <webview>.
const uiOf = (wc: Electron.WebContents): Electron.WebContents => wc.hostWebContents ?? wc
function privateWinOf(wc: Electron.WebContents): { id: number; profileId: string; partitions: Set<string> } | null {
  const win = BrowserWindow.fromWebContents(uiOf(wc))
  const info = win ? privateWindows.get(win.id) : undefined
  return win && info ? { id: win.id, ...info } : null
}
// Solo a nuestras ventanas: las emergentes de inicio de sesión muestran webs ajenas.
function broadcast(channel: string, ...args: unknown[]): void {
  for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed() && (w === mainWindow || privateWindows.has(w.id))) w.webContents.send(channel, ...args)
}
// Cada ventana, ante la interfaz que la dibuja: ventana de la que viene un mensaje.
const windowOf = (e: { sender: Electron.WebContents }): BrowserWindow | null => BrowserWindow.fromWebContents(e.sender)
let tray: Tray | null = null
let isQuitting = false
const partitionSessions = new Map<string, Session>()
// Se resuelve cuando termina la limpieza de caché del arranque (ver whenReady): ninguna sesión
// se abre antes, así no se borra una carpeta que Chromium ya está usando.
let startupCleanupDone: Promise<unknown> = Promise.resolve()

// Tope del caché HTTP de cada sesión mientras la app está abierta (la mitad del límite
// elegido; el resto es para el código compilado y los datos sin conexión).
{
  const limitMB = getSettings().cacheLimitMB
  if (limitMB > 0) app.commandLine.appendSwitch('disk-cache-size', String(Math.round((limitMB * 1024 * 1024) / 2)))
}

function broadcastState(): void {
  broadcast('state:changed', store.store as AppState)
}

initDarkMode((wc) => {
  const meta = metaForSession(wc.session)
  if (!meta) return 'off'
  const valid = (m: unknown): 'off' | 'auto' | 'force' => (m === 'auto' || m === 'force' ? m : 'off')
  if (isFreeBrowserInstance(meta.instanceId)) return valid(getSettings().browserDarkMode)
  const inst = store.get('profiles').find((p) => p.id === meta.profileId)?.services.find((x) => x.instanceId === meta.instanceId)
  return valid(inst?.darkMode)
})
store.onDidChange('profiles', () => {
  reapplyAllDarkModes()
  scheduleIconSync()
})
store.onDidChange('customServices', () => scheduleIconSync())
let iconSyncTimer: NodeJS.Timeout | null = null
// Al añadir/quitar redes o perfiles se descargan los iconos nuevos y se borran los de
// redes que ya no están en ningún perfil.
function scheduleIconSync(): void {
  if (iconSyncTimer) clearTimeout(iconSyncTimer)
  iconSyncTimer = setTimeout(() => void syncServiceIcons(), 300)
}
store.onDidChange('settings', (next, previous) => {
  reapplyAllDarkModes()
  if (next?.defaultZoom !== previous?.defaultZoom) reapplyZoom()
})
onZoomChanged((state) => broadcast('zoom:changed', state))
nativeViews.setGuestFocusHandler((profileId, instanceId) => handleGuestFocus(profileId, instanceId))

registerCustomCatalog(store.get('customServices'))
store.onDidChange('customServices', (next) => registerCustomCatalog(next ?? []))

// Varias escrituras seguidas (p.ej. arrastrar para reordenar) se agrupan en un solo
// envío a la interfaz, en vez de serializar y mandar el estado completo por cada una.
let broadcastTimer: NodeJS.Timeout | null = null
store.onDidAnyChange(() => {
  if (broadcastTimer) return
  broadcastTimer = setTimeout(() => {
    broadcastTimer = null
    broadcastState()
  }, 40)
})

function partitionFor(profileId: string, instanceId: string, privateWin?: number): string {
  // En una ventana privada TODO vive en memoria, aparte de las sesiones normales.
  if (privateWin !== undefined) return `private-w${privateWin}-${profileId}__${instanceId}`
  // Las pestañas privadas usan una sesión sin `persist:`: vive solo en memoria.
  if (instanceId === PRIVATE_TAB_INSTANCE_ID) return `private-${profileId}`
  return `persist:${profileId}__${instanceId}`
}

function metaCatalogId(profileId: string, instanceId: string): string | undefined {
  return store.get('profiles').find((p) => p.id === profileId)?.services.find((x) => x.instanceId === instanceId)?.catalogId
}

// `from` es la sesión que pide la pestaña: se abre en su perfil, y privada si ella lo es.
// `background`: se abre sin cambiar de pestaña (Ctrl + clic o botón central).
// `ui`: la interfaz que debe abrir la pestaña (la de la ventana desde la que se pidió).
function sendOpenTab(raw: unknown, from?: { profileId: string; instanceId: string } | null, background = false, ui?: Electron.WebContents): void {
  const url = safeHttpUrl(raw)
  const target = ui ?? mainWindow?.webContents
  if (url && target && !target.isDestroyed()) target.send('browser:open-tab', url, from?.instanceId === PRIVATE_TAB_INSTANCE_ID, from?.profileId, background)
}

// Cuánto vale un clic o una tecla para que la página pueda abrir una pestaña.
const POPUP_GESTURE_MS = 5000
const GESTURES = new Set(['mouseDown', 'mouseUp', 'keyDown', 'rawKeyDown', 'gestureTap', 'touchEnd'])

// ¿Se está viendo el panel de navegador? Lo avisa la interfaz; decide qué atajos se interceptan.
const browserViewActive = new Map<number, boolean>()

// Las vistas nativas no tienen barra de búsqueda y su zoom lo lleva main/zoom.ts.
const NOT_IN_NATIVE = /^(find|hard-reload|zoom-)/

// Intercepta los atajos de la app antes de que los reciba la página con el foco, y se los
// pasa a la interfaz.
function forwardShortcuts(wc: Electron.WebContents, native = false): void {
  wc.on('before-input-event', (event, input) => {
    const ui = uiOf(wc)
    const action = browserShortcutFromInput(input, browserViewActive.get(ui.id) ?? false)
    if (!action || (native && NOT_IN_NATIVE.test(action))) return
    event.preventDefault()
    if (!ui.isDestroyed()) ui.send('shortcut:action', action)
  })
}

// Borra todo rastro de una red en un perfil: sesión (cookies, IndexedDB, caché), vista
// nativa, insignia y registros internos. Antes solo se quitaba de la lista y los datos
// de sesión se quedaban en disco.
function purgeInstance(profileId: string, instanceId: string): void {
  badge.removeInstance(instanceId)
  badge.setUnread(instanceId, 0, mainWindow)
  const partition = partitionFor(profileId, instanceId)
  store.set('removedPartitions', [...(store.get('removedPartitions') ?? []), `${profileId}__${instanceId}`].slice(-500))
  partitionSessions.delete(partition)
  partitionMeta.delete(partition)
  extensions.forgetSession(partition)
  browserData.setSavedZoom(`s:${instanceId}`, null)
  if (mainWindow && nativeViews.hasNativeView(instanceId)) nativeViews.destroyNativeView(mainWindow, instanceId)
  const ses = session.fromPartition(partition)
  void Promise.all([ses.clearStorageData(), ses.clearCache()]).catch(() => undefined)
}


// Concedido/denegado en vivo, según el interruptor de la red, el maestro global y "No
// molestar" — igual que si un usuario real hubiera concedido o denegado el permiso de
// notificaciones para ese sitio en Chrome. A diferencia de sustituir la Notification
// API en la página, esto es indistinguible de un navegador genuino.
function isNotificationAllowedForInstance(instanceId: string): boolean {
  const settings = getSettings()
  if (!settings.globalNotifications) return false
  if (isWithinDnd()) return false
  for (const profile of store.get('profiles')) {
    const instance = profile.services.find((s) => s.instanceId === instanceId)
    if (instance) return instance.notificationsEnabled
  }
  return true
}

const ALWAYS_ALLOWED_PERMISSIONS = ['clipboard-sanitized-write', 'fullscreen', 'pointerLock']
// Cámara/micrófono se auto-conceden para el catálogo curado (Discord, Teams, Meet…)
// pero NO para las pestañas de navegador libres, que pueden ir a cualquier URL — ahí
// cualquier sitio al que navegues obtendría cámara/mic sin ningún aviso real.
// Compartir pantalla ('display-capture') llega aparte desde Electron 45; además de esto, antes
// de compartir se pregunta (ver setDisplayMediaRequestHandler).
const TRUSTED_ONLY_PERMISSIONS = ['media', 'display-capture']

// --- Cámara y micrófono por sitio (pestañas del navegador) ---
const mediaOrigin = (url: string | undefined): string | null => {
  try {
    const u = new URL(url ?? '')
    return u.protocol === 'https:' || u.hostname === 'localhost' ? u.origin : null
  } catch {
    return null
  }
}
// Las ventanas privadas no guardan nada: su decisión vale solo mientras la app esté abierta.
const sessionMediaDecisions = new Map<string, 'allow' | 'deny'>()
const pendingMediaAsks = new Map<string, Promise<boolean>>()

function savedMediaDecision(origin: string | undefined): 'allow' | 'deny' | undefined {
  const key = mediaOrigin(origin)
  if (!key) return undefined
  return (store.get('sitePermissions') ?? {})[key] ?? sessionMediaDecisions.get(key)
}

function askMediaPermission(url: string | undefined, isPrivate: boolean): Promise<boolean> {
  const origin = mediaOrigin(url)
  if (!origin) return Promise.resolve(false)
  const known = savedMediaDecision(origin)
  if (known) return Promise.resolve(known === 'allow')
  const waiting = pendingMediaAsks.get(origin)
  if (waiting) return waiting
  const ask = (async (): Promise<boolean> => {
    const options: Electron.MessageBoxOptions = {
      type: 'question',
      buttons: [tr('perm.allow'), tr('perm.deny')],
      defaultId: 1,
      cancelId: 1,
      title: tr('perm.title', { site: new URL(origin).host }),
      message: tr('perm.title', { site: new URL(origin).host }),
      ...(isPrivate ? {} : { checkboxLabel: tr('perm.remember'), checkboxChecked: true })
    }
    const { response, checkboxChecked } = mainWindow && !mainWindow.isDestroyed() ? await dialog.showMessageBox(mainWindow, options) : await dialog.showMessageBox(options)
    const allow = response === 0
    const decision = allow ? 'allow' : 'deny'
    if (isPrivate) sessionMediaDecisions.set(origin, decision)
    else if (checkboxChecked) store.set('sitePermissions', { ...(store.get('sitePermissions') ?? {}), [origin]: decision })
    return allow
  })().finally(() => pendingMediaAsks.delete(origin))
  pendingMediaAsks.set(origin, ask)
  return ask
}

// profileId/instanceId de cada sesión creada, para poder ir "hacia atrás" desde un
// webContents (p.ej. cuando gana el foco por un clic en una notificación) hasta saber
// qué red y qué perfil es — sin tener que parsear la cadena de la partición, que podría
// ser ambigua si algún id generado contuviera el separador "__".
const partitionMeta = new Map<string, { profileId: string; instanceId: string; privateWin?: number }>()

function metaForSession(ses: Session): { profileId: string; instanceId: string; privateWin?: number } | null {
  for (const [partition, meta] of partitionMeta) {
    if (partitionSessions.get(partition) === ses) return meta
  }
  return null
}

// Configura filtrado de rastreadores + permisos + extensiones por partición, una sola vez por partición.
function configurePartition(partition: string, profileId: string, instanceId: string, privateWin?: number): void {
  if (partitionSessions.has(partition)) return
  const ses = session.fromPartition(partition)
  partitionSessions.set(partition, ses)
  partitionMeta.set(partition, { profileId, instanceId, ...(privateWin !== undefined ? { privateWin } : {}) })
  const isAdHocBrowserTab = isFreeBrowserInstance(instanceId)

  ses.webRequest.onBeforeRequest({ urls: ['*://*/*'] }, (details, callback) => {
    const blockTrackers = getSettings().blockTrackers
    if (blockTrackers && isTrackerUrl(details.url)) {
      callback({ cancel: true })
    } else {
      callback({ cancel: false })
    }
  })

  // Cámara/micro solo para la propia página de la red: si la red navega a otro sitio
  // (un enlace, una redirección), ese sitio no hereda el permiso.
  const originAllowed = (url: string | undefined): boolean => {
    if (isAdHocBrowserTab) return false
    const entry = getCatalogEntry(metaCatalogId(profileId, instanceId) ?? '')
    if (!entry || !url) return false
    try {
      const host = new URL(url).hostname
      const base = entry.domain.split('.').slice(-2).join('.')
      return host === base || host.endsWith(`.${base}`)
    } catch {
      return false
    }
  }

  ses.setPermissionRequestHandler((_webContents, permission, callback, details) => {
    if (permission === 'notifications') {
      callback(privateWin === undefined && isNotificationAllowedForInstance(instanceId))
      return
    }
    // Cámara y micrófono en una pestaña del navegador: se pregunta por sitio.
    if (permission === 'media' && isAdHocBrowserTab) {
      void askMediaPermission(details.requestingUrl, privateWin !== undefined).then(callback)
      return
    }
    if (TRUSTED_ONLY_PERMISSIONS.includes(permission)) {
      callback(originAllowed(details.requestingUrl))
      return
    }
    callback(ALWAYS_ALLOWED_PERMISSIONS.includes(permission))
  })

  ses.setPermissionCheckHandler((_webContents, permission, requestingOrigin) => {
    if (permission === 'notifications') return privateWin === undefined && isNotificationAllowedForInstance(instanceId)
    if (permission === 'media' && isAdHocBrowserTab) return savedMediaDecision(requestingOrigin) === 'allow'
    if (TRUSTED_ONLY_PERMISSIONS.includes(permission)) return originAllowed(requestingOrigin)
    return ALWAYS_ALLOWED_PERMISSIONS.includes(permission)
  })

  ses.setDisplayMediaRequestHandler?.(async (_request, callback) => {
    // Compartir pantalla: nunca desde una pestaña de navegador libre (cualquier web
    // podría capturarte la pantalla), y en las redes solo tras confirmarlo tú — antes se
    // concedía en silencio a cualquier página cargada en la red.
    if (isAdHocBrowserTab) return callback({})
    try {
      const options: Electron.MessageBoxOptions = {
        type: 'question',
        buttons: [tr('dialog.share.button'), tr('common.cancel')],
        defaultId: 1,
        cancelId: 1,
        title: tr('dialog.share.title'),
        message: tr('dialog.share.message', { name: getCatalogEntry(metaCatalogId(profileId, instanceId) ?? '')?.name ?? tr('dialog.share.fallbackName') }),
        detail: tr('dialog.share.detail')
      }
      const { response } = mainWindow ? await dialog.showMessageBox(mainWindow, options) : await dialog.showMessageBox(options)
      if (response !== 0) return callback({})
      const sources = await desktopCapturer.getSources({ types: ['screen'] })
      callback(sources[0] ? { video: sources[0], audio: 'loopback' } : {})
    } catch {
      callback({})
    }
  })

  // Las descargas se apuntan en la lista del navegador; al terminar una hay un aviso que,
  // al pulsarlo, abre la carpeta con el archivo.
  ses.on('will-download', (_e, item) => {
    downloads.trackDownload(item, (name, path) => {
      if (isWithinDnd()) return
      const notification = new Notification({ title: tr('download.done'), body: name })
      notification.on('click', () => shell.showItemInFolder(path))
      notification.show()
    })
  })

  ses.setUserAgent(app.userAgentFallback)

  // Las extensiones no se cargan en las pestañas ni ventanas privadas.
  if (instanceId !== PRIVATE_TAB_INSTANCE_ID && privateWin === undefined) {
    extensions.syncExtensionsForSession(partition, ses, extensionScopeKey(profileId, instanceId)).catch((err) => console.warn('[Socialite] sync extensiones:', err))
  }
}

// Con qué clave se compara el "dónde se usa" de una extensión: el id de catálogo de la
// red, o el del navegador en las pestañas libres.
function extensionScopeKey(profileId: string, instanceId: string): string | undefined {
  return instanceId === BROWSER_TAB_INSTANCE_ID ? BROWSER_TAB_INSTANCE_ID : metaCatalogId(profileId, instanceId)
}

async function resyncAllExtensions(): Promise<void> {
  for (const [partition, ses] of partitionSessions) {
    const meta = partitionMeta.get(partition)
    // Las pestañas y ventanas privadas no llevan extensiones.
    if (!meta || meta.instanceId === PRIVATE_TAB_INSTANCE_ID || meta.privateWin !== undefined) continue
    await extensions.syncExtensionsForSession(partition, ses, extensionScopeKey(meta.profileId, meta.instanceId))
  }
}

function applyLoginItemSettings(): void {
  applyAutostart(getSettings().startAtLogin)
}

// En dev corremos directo desde la carpeta del proyecto (build/icon-256.png existe ahí
// mismo); en el paquete instalado (pacman/AppImage/deb) esa carpeta no viaja con la app
// — por eso el icono de la bandeja se veía en blanco. electron-builder copia una copia a
// resources/ vía "extraResources" (ver package.json), y la buscamos ahí cuando corresponde.
function iconPath(): string {
  if (app.isPackaged) return join(process.resourcesPath, 'icon-256.png')
  return join(__dirname, '../../build/icon-256.png')
}

function buildTrayMenu(): Electron.Menu {
  const settings = getSettings()
  const focusLeft = settings.focusUntil - Date.now()
  const startFocus = (minutes: number) => () => store.set('settings.focusUntil', Date.now() + minutes * 60_000)
  return Menu.buildFromTemplate([
    { label: tr('tray.open'), click: () => showWindow('tray-menu') },
    { type: 'separator' },
    {
      label: tr('tray.dnd'),
      type: 'checkbox',
      checked: settings.dnd.enabled,
      click: (item) => {
        store.set('settings.dnd.enabled', item.checked)
      }
    },
    {
      label: focusLeft > 0 ? tr('tray.focusLeft', { n: Math.ceil(focusLeft / 60_000) }) : tr('tray.focus'),
      submenu: [
        { label: tr('tray.focus25'), click: startFocus(25) },
        { label: tr('tray.focus50'), click: startFocus(50) },
        { label: tr('tray.focus120'), click: startFocus(120) },
        { label: tr('tray.focusOff'), enabled: focusLeft > 0, click: () => store.set('settings.focusUntil', 0) }
      ]
    },
    { type: 'separator' },
    { label: tr('tray.quit'), click: () => { isQuitting = true; app.quit() } }
  ])
}

let trayRefreshTimer: NodeJS.Timeout | null = null

function refreshTray(): void {
  if (!tray) return
  tray.setContextMenu(buildTrayMenu())
  const { focusUntil } = getSettings()
  tray.setToolTip(focusUntil > Date.now() ? `Socialite — ${tr('tray.focus')}` : 'Socialite')
  // Al terminar el modo concentración, el menú y el tooltip se actualizan solos.
  if (trayRefreshTimer) clearTimeout(trayRefreshTimer)
  const left = focusUntil - Date.now()
  if (left > 0) trayRefreshTimer = setTimeout(refreshTray, Math.min(left + 500, 60_000))
}

function createTray(): void {
  const icon = nativeImage.createFromPath(iconPath()).resize({ width: 32, height: 32 })
  tray = new Tray(icon)
  refreshTray()
  tray.on('click', () => showWindow('tray-click'))
  store.onDidChange('settings', () => refreshTray())
}

// Salto pendiente: una red pidió atención mientras la ventana estaba oculta o en segundo
// plano y no la trajimos al frente (ver handleGuestFocus). Se aplica la próxima vez que
// TÚ abras la ventana.
let pendingJump: { profileId: string; instanceId: string } | null = null

// Registro de por qué se mostró la ventana (último ~64 KB). Si alguna vez vuelve a
// aparecer sola, el motivo queda en <userData>/show-window.log.
function logShow(reason: string): void {
  try {
    const file = join(app.getPath('userData'), 'show-window.log')
    let prev = ''
    try {
      prev = readFileSync(file, 'utf-8')
    } catch {
      /* primera vez */
    }
    writeFileSync(file, (prev + `${new Date().toISOString()} ${reason}\n`).slice(-65536))
  } catch {
    /* el registro es solo diagnóstico */
  }
}

function showWindow(reason: string): void {
  if (!mainWindow) return
  logShow(reason)
  if (mainWindow.isMinimized()) mainWindow.restore()
  mainWindow.show()
  mainWindow.focus()
  if (pendingJump) {
    mainWindow.webContents.send('service:request-focus', pendingJump.profileId, pendingJump.instanceId)
    pendingJump = null
  }
}

// Una red embebida pidió el foco (casi siempre un `window.focus()` de su página). Eso
// pasa al hacer clic en una notificación... pero también por su cuenta: algunas webs lo
// llaman al llegar un mensaje o una llamada, y como no hay forma fiable de distinguir
// ambos casos, traer la ventana al frente cada vez la hacía saltar encima de lo que
// estuvieras haciendo (un juego, por ejemplo). Por defecto ya NO se fuerza el primer
// plano; solo si el usuario activa "Traer al frente al pulsar una notificación".
function handleGuestFocus(profileId: string, instanceId: string): void {
  if (!mainWindow) return
  if (getSettings().focusOnNotificationClick) {
    showWindow(`guest-focus:${instanceId}`)
    mainWindow.webContents.send('service:request-focus', profileId, instanceId)
    return
  }
  if (!mainWindow.isFocused()) pendingJump = { profileId, instanceId }
}

let uiCrashes: number[] = []

// Lo que comparten la ventana principal y las privadas: los <webview> solo cargan nuestro
// preload y quedan aislados, los atajos y los enlaces que abren pestañas van a la interfaz
// de ESA ventana, y la interfaz nunca navega a contenido remoto.
function hookWindow(win: BrowserWindow, isPrivate: boolean): void {
  // El pellizco del touchpad no debe ampliar la interfaz propia (las páginas web de dentro
  // son otros contenidos y sí pueden ampliarse).
  win.webContents.setVisualZoomLevelLimits(1, 1)
  // Sin esto, Chromium limita agresivamente los timers de cualquier <webview> que no
  // esté visible (aunque siga "abierto" de fondo, incluida la ventana minimizada o en
  // la bandeja). WhatsApp Web depende de un websocket con heartbeat constante para
  // mantener la sesión enlazada; si se limita el tiempo suficiente, el socket muere,
  // WhatsApp lo trata como una desconexión real y al volver hay que recargar todo — y,
  // si pasa demasiado tiempo así, cierra la sesión y pide escanear el QR de nuevo.
  // Los <webview> solo pueden cargar nuestro preload y deben quedar aislados: aunque el
  // código de la interfaz fallara, un webview nunca recibe Node ni abre ventanas libres.
  win.webContents.on('will-attach-webview', (_e, webPreferences, params) => {
    // Siempre y solo nuestro preload, sin importar lo que pida el atributo del <webview>.
    webPreferences.preload = join(__dirname, '../preload/webview.js')
    // El preload se comporta distinto en una pestaña de navegador que en una red.
    const meta = partitionMeta.get(params.partition ?? '')
    webPreferences.additionalArguments = meta && isFreeBrowserInstance(meta.instanceId) ? [BROWSER_TAB_ARG] : []
    webPreferences.sandbox = true
    webPreferences.nodeIntegration = false
    webPreferences.nodeIntegrationInSubFrames = false
    webPreferences.contextIsolation = true
    webPreferences.webSecurity = true
    webPreferences.allowRunningInsecureContent = false
  })
  // La ventana de la interfaz nunca debe navegar a contenido remoto (heredaría el
  // preload con acceso al API de Socialite).
  win.webContents.on('will-navigate', (e, url) => {
    const dev = process.env['ELECTRON_RENDERER_URL']
    if (url.startsWith('file://') || (dev && url.startsWith(dev))) return
    e.preventDefault()
    const safe = safeHttpUrl(url)
    if (safe) sendOpenTab(safe, null, false, win.webContents)
  })

  win.webContents.on('did-attach-webview', (_e, webContents) => {
    const owner = metaForSession(webContents.session)
    // Las redes no se frenan al quedar ocultas (ver arriba). Las pestañas del navegador sí,
    // como en cualquier navegador: muchas pestañas a toda máquina vuelven lenta la app.
    if (!owner || !isFreeBrowserInstance(owner.instanceId)) webContents.setBackgroundThrottling(false)
    if (owner) attachZoom(webContents, owner)
    // Dirección del enlace sobre el que está el ratón (se enseña abajo a la izquierda).
    webContents.on('update-target-url', (_e, target) => !win.isDestroyed() && win.webContents.send('link:hover', target))
    if (owner && !isFreeBrowserInstance(owner.instanceId)) trackCustomCss(webContents, owner.instanceId)
    attachContextMenu(webContents, (url) => sendOpenTab(url, metaForSession(webContents.session), false, win.webContents))
    // Un enlace que la propia página intenta abrir en pestaña/ventana nueva
    // (target=_blank, window.open(), "compartir esto"...) — en vez de dejar que
    // Electron abra una ventana nativa aparte, lo mandamos al panel de pestañas de
    // navegador de la propia app, como haría cualquier navegador normal. Aplica igual
    // a las redes del catálogo que a las pestañas de navegador (una pestaña puede abrir
    // otra). Ojo: esto solo cubre enlaces que la página abre con target=_blank/
    // window.open() — un sitio que navega en el mismo marco (o maneja el clic con su
    // propio router, como algunos enlaces de WhatsApp) no pasa por aquí; para ESE caso
    // el menú de clic derecho ("Abrir enlace en nueva pestaña") es la vía universal,
    // igual que en cualquier navegador real.
    // Solo si vienes de hacer clic o pulsar una tecla en ella: así los anuncios no abren
    // pestañas por su cuenta.
    let lastGesture = 0
    webContents.on('input-event', (_event, input) => {
      if (GESTURES.has(input.type)) lastGesture = Date.now()
    })
    webContents.setWindowOpenHandler(({ url, disposition, features }) => {
      const kind = popupKind(url, disposition, features, Date.now() - lastGesture < POPUP_GESTURE_MS)
      if (kind === 'window') {
        return {
          action: 'allow',
          overrideBrowserWindowOptions: {
            parent: win,
            frame: true,
            transparent: false,
            autoHideMenuBar: true,
            backgroundColor: '#ffffff',
            icon: iconPath(),
            webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, webviewTag: false }
          }
        }
      }
      if (kind === 'tab') sendOpenTab(url, metaForSession(webContents.session), disposition === 'background-tab', win.webContents)
      return { action: 'deny' }
    })
    webContents.on('did-create-window', (popup) => hookPopup(popup, webContents.session, win))
    // Los atajos de teclado normales de un navegador (Ctrl+T, Ctrl+W...) los interpreta
    // el renderer — pero un <webview> es un proceso de contenido aparte: si el foco está
    // dentro (escribiendo en WhatsApp, por ejemplo), esas teclas nunca le llegan al
    // `window` de nuestra propia página. Los interceptamos aquí, en el propio guest,
    // ANTES de que el sitio los reciba, y se los reenviamos al renderer para que decida
    // qué hacer (sabe si estás en una pestaña de navegador o en una red, y cuál).
    forwardShortcuts(webContents)
    // No interceptamos la Notification API (ver preload/webview.ts), así que el clic en
    // una notificación lo maneja el propio sitio — casi todos llaman a algo como
    // `window.focus()` sobre su propia página al hacer clic. Cuando eso pasa en una red
    // que ahora mismo NO se está mostrando, lo tomamos como "quiere ver esto" — traemos
    // la ventana al frente y le pedimos al renderer que cambie a esa red (y de perfil,
    // si hace falta). Es lo más parecido a un "responder desde la notificación" que se
    // puede lograr sin automatizar el DOM de cada red.
    webContents.on('focus', () => {
      const meta = metaForSession(webContents.session)
      if (!meta || isFreeBrowserInstance(meta.instanceId) || meta.privateWin !== undefined) return
      handleGuestFocus(meta.profileId, meta.instanceId)
    })
  })

  // Si la interfaz se recarga (o se recupera de un cuelgue), lo que dependía de ella se
  // suelta: los atajos en pausa y las vistas nativas, que si no quedaban flotando encima.
  if (!isPrivate) {
    win.webContents.on('did-navigate', () => {
      setShortcutsPaused(false)
      nativeViews.destroyAllNativeViews(win)
    })
  }

  // Mismo interceptor que arriba, para cuando el foco está en la propia app (la barra
  // lateral, un modal...) y no dentro de ningún <webview>.
  forwardShortcuts(win.webContents)

  const notifyMaximizedState = (): void => {
    if (win && !win.isDestroyed()) {
      win.webContents.send('window:maximized-changed', win.isMaximized())
    }
  }
  // Windows y Linux (X11) entregan los botones atrás/adelante del ratón como "app-command".
  win.on('app-command', (_e, command) => {
    if (command === 'browser-backward') win.webContents.send('shortcut:action', 'back')
    if (command === 'browser-forward') win.webContents.send('shortcut:action', 'forward')
  })
  win.on('maximize', notifyMaximizedState)
  win.on('unmaximize', notifyMaximizedState)

  win.webContents.setWindowOpenHandler(({ url }) => {
    // Enlaces externos (p.ej. "abrir en el navegador", oauth de terceros que se sale del flujo) → navegador del sistema.
    const safe = safeHttpUrl(url, true)
    if (safe) void shell.openExternal(safe)
    return { action: 'deny' }
  })
}

// Ventana emergente de una red o pestaña (inicio de sesión). Sin barra de direcciones, el título
// enseña siempre de qué sitio es. Lo que ella intente abrir va a pestañas.
function hookPopup(popup: BrowserWindow, ses: Session, ui: BrowserWindow): void {
  popup.on('page-title-updated', (e, title) => {
    e.preventDefault()
    let host = ''
    try {
      host = new URL(popup.webContents.getURL()).host
    } catch {
      /* about:blank */
    }
    popup.setTitle(host ? `${host} — ${title}` : title)
  })
  popup.webContents.setWindowOpenHandler(({ url }) => {
    sendOpenTab(url, metaForSession(ses), false, ui.webContents)
    return { action: 'deny' }
  })
}

// ¿Hay un compositor que dibuje la transparencia de la ventana? Se averigua al arrancar
// (ver compositor.ts). Sin él, la ventana va opaca y con las esquinas rectas.
let composited = true
// En Linux la ventana es transparente para poder redondear las esquinas con CSS (en
// Windows 11 las redondea el sistema; en Windows no se usa transparencia porque
// impide cambiar el tamaño de la ventana).
const transparentWindow = (): boolean => process.platform === 'linux' && composited
const NO_COMPOSITOR_ARG = '--socialite-no-compositor'
const windowArgs = (): string[] => (process.platform === 'linux' && !composited ? [NO_COMPOSITOR_ARG] : [])

function createWindow(): void {
  const saved = loadWindowState()
  const bounds = saved ? saved.bounds : sizedForScreen(1360, 860)
  const work = screen.getDisplayMatching(bounds).workArea
  mainWindow = new BrowserWindow({
    ...bounds,
    minWidth: Math.min(980, work.width),
    minHeight: Math.min(620, work.height),
    show: false,
    frame: false,
    transparent: transparentWindow(),
    // Las dibuja la propia interfaz; desde Electron 43 el sistema las añadiría otra vez.
    roundedCorners: process.platform !== 'linux',
    backgroundColor: transparentWindow() ? '#00000000' : nativeTheme.shouldUseDarkColors ? '#111218' : '#ffffff',
    icon: iconPath(),
    webPreferences: {
      additionalArguments: windowArgs(),
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: true,
      spellcheck: getSettings().spellcheck
    }
  })

  if (saved?.maximized) mainWindow.maximize()
  trackWindowState(mainWindow)

  Menu.setApplicationMenu(null)
  if (getSettings().alwaysOnTop) mainWindow.setAlwaysOnTop(true)

  hookTabWake(mainWindow.webContents)
  hookWindow(mainWindow, false)

  // Lanzada al iniciar sesión (--hidden) arranca solo en la bandeja, sin abrir la ventana.
  // Si el proceso de la interfaz se cae, se registra y se recarga en vez de dejar la
  // ventana en blanco; si se cuelga, solo se anota (suele recuperarse sola).
  mainWindow.webContents.on('render-process-gone', (_e, details) => {
    logError('render-process-gone', JSON.stringify(details))
    // Máximo 3 recargas por minuto: si se cae al arrancar, no entra en un bucle infinito.
    const now = Date.now()
    uiCrashes = uiCrashes.filter((t) => now - t < 60_000).concat(now)
    if (details.reason !== 'clean-exit' && details.reason !== 'killed' && uiCrashes.length <= 3) setTimeout(() => mainWindow?.webContents.reload(), 500)
  })
  mainWindow.on('unresponsive', () => logError('unresponsive', 'La ventana dejó de responder'))

  mainWindow.on('ready-to-show', () => {
    if (!process.argv.includes(HIDDEN_ARG)) mainWindow?.show()
  })

  mainWindow.on('close', (e) => {
    const { closeToTray } = getSettings()
    if (!isQuitting && closeToTray) {
      e.preventDefault()
      mainWindow?.hide()
    }
  })
  // Sin bandeja, cerrar la ventana principal cierra la app entera (y con ella las privadas).
  mainWindow.on('closed', () => {
    mainWindow = null
    if (!isQuitting) app.quit()
  })

  const notifyMain = (): void => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('window:maximized-changed', mainWindow.isMaximized())
  }
  mainWindow.on('maximize', notifyMain)
  mainWindow.on('unmaximize', notifyMain)

  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

// Ventana privada: como una ventana de incógnito de cualquier navegador. Es la misma interfaz
// con las mismas redes del perfil, pero sin ninguna sesión: todo vive en memoria y se borra
// al cerrarla.
function openPrivateWindow(profileId: string, url?: string): void {
  const bounds = sizedForScreen(1240, 800)
  const win = new BrowserWindow({
    ...bounds,
    minWidth: Math.min(900, bounds.width),
    minHeight: Math.min(560, bounds.height),
    show: false,
    frame: false,
    transparent: transparentWindow(),
    roundedCorners: process.platform !== 'linux',
    backgroundColor: transparentWindow() ? '#00000000' : '#17171c',
    title: 'Socialite',
    icon: iconPath(),
    webPreferences: {
      additionalArguments: windowArgs(),
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: true,
      spellcheck: getSettings().spellcheck
    }
  })
  const id = win.id
  const info = { profileId, partitions: new Set<string>() }
  privateWindows.set(id, info)
  hookWindow(win, true)
  win.on('ready-to-show', () => win.show())
  const notify = (): void => {
    if (!win.isDestroyed()) win.webContents.send('window:maximized-changed', win.isMaximized())
  }
  win.on('maximize', notify)
  win.on('unmaximize', notify)
  // Al cerrarla se vacía todo lo que abrió: cookies, almacenamiento, caché y conexiones.
  win.on('closed', () => {
    privateWindows.delete(id)
    browserViewActive.delete(win.webContents.id)
    for (const partition of info.partitions) {
      const ses = partitionSessions.get(partition)
      partitionSessions.delete(partition)
      partitionMeta.delete(partition)
      if (ses) void Promise.all([ses.clearStorageData(), ses.clearCache(), ses.closeAllConnections()]).catch(() => undefined)
    }
  })
  const query: Record<string, string> = { private: profileId }
  if (url) query.open = url
  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    const u = new URL(process.env['ELECTRON_RENDERER_URL'])
    for (const [k, v] of Object.entries(query)) u.searchParams.set(k, v)
    void win.loadURL(u.toString())
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'), { query })
  }
}

// Los canales de IPC solo los puede llamar la interfaz propia (la página local de la ventana,
// en su marco principal). Una página web que acabara dentro de una ventana o de un webview no
// debe poder tocar ajustes, archivos ni sesiones. Los canales "nativeview:" los envía el preload
// de las vistas nativas (Gmail/Outlook) y llevan su propia comprobación.
function isTrustedUiSender(e: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent): boolean {
  const frame = e.senderFrame
  if (!frame || frame.parent !== null) return false
  const dev = process.env['ELECTRON_RENDERER_URL']
  const url = frame.url
  if (!(url.startsWith('file://') || (is.dev && !!dev && url.startsWith(dev)))) return false
  return BrowserWindow.fromWebContents(e.sender) !== null
}

function guardIpc(): void {
  const handle = ipcMain.handle.bind(ipcMain)
  const on = ipcMain.on.bind(ipcMain)
  ipcMain.handle = ((channel: string, listener: Parameters<typeof ipcMain.handle>[1]) =>
    handle(channel, (e, ...args) => {
      if (!isTrustedUiSender(e)) {
        logError('ipc', `canal ${channel} rechazado: remitente no confiable`)
        throw new Error('Remitente no permitido')
      }
      return listener(e, ...args)
    })) as typeof ipcMain.handle
  ipcMain.on = ((channel: string, listener: Parameters<typeof ipcMain.on>[1]) =>
    on(channel, (e, ...args) => {
      if (!channel.startsWith('nativeview:') && !isTrustedUiSender(e)) {
        logError('ipc', `canal ${channel} rechazado: remitente no confiable`)
        return
      }
      listener(e, ...args)
    })) as typeof ipcMain.on
}

function registerIpc(): void {
  guardIpc()
  ipcMain.handle('system-colors:get', () => getSystemColors())
  ipcMain.handle('permissions:list', () => store.get('sitePermissions') ?? {})
  ipcMain.handle('permissions:remove', (_e, origin: unknown) => {
    if (typeof origin !== 'string') return store.get('sitePermissions') ?? {}
    const { [origin]: _gone, ...rest } = store.get('sitePermissions') ?? {}
    store.set('sitePermissions', rest)
    return rest
  })
  ipcMain.handle('app:get-state', () => store.store as AppState)

  ipcMain.handle('app:update-settings', (_e, rawPatch: Partial<AppState['settings']>) => {
    const patch = sanitizeSettingsPatch(rawPatch)
    store.set('settings', { ...getSettings(), ...patch })
    if (patch.startAtLogin !== undefined) applyLoginItemSettings()
    if (patch.shortcuts !== undefined) setCustomShortcuts(patch.shortcuts)
    if (patch.alwaysOnTop !== undefined) mainWindow?.setAlwaysOnTop(patch.alwaysOnTop)
    return store.store as AppState
  })

  ipcMain.handle('profile:add', (_e, data: { name: string; icon: string; color: string }) => {
    const profile: Profile = { id: nanoid(8), name: data.name || tr('rail.newProfile'), defaultName: false, icon: data.icon || 'User', color: data.color || '#6C5CE7', services: [] }
    store.set('profiles', [...store.get('profiles'), profile])
    return profile
  })

  ipcMain.handle('profile:update', (_e, id: string, patch: Partial<Profile>) => {
    // Solo estos campos: la interfaz no puede tocar el id ni las redes del perfil por aquí.
    const clean: Partial<Profile> = {}
    if (typeof patch?.name === 'string' && patch.name.trim()) clean.name = patch.name.trim()
    if (typeof patch?.icon === 'string') clean.icon = patch.icon
    if (typeof patch?.color === 'string') clean.color = patch.color
    if (typeof patch?.defaultName === 'boolean') clean.defaultName = patch.defaultName
    store.set('profiles', store.get('profiles').map((p) => (p.id === id ? { ...p, ...clean } : p)))
  })

  ipcMain.handle('profile:delete', (_e, id: string) => {
    const doomed = store.get('profiles').find((p) => p.id === id)
    for (const inst of doomed?.services ?? []) purgeInstance(id, inst.instanceId)
    // Pestañas de navegador del perfil: su sesión, marcadores, historial y pestañas guardadas.
    if (doomed) {
      purgeInstance(id, BROWSER_TAB_INSTANCE_ID)
      purgeInstance(id, PRIVATE_TAB_INSTANCE_ID)
      browserData.deleteProfileData(id)
    }
    if (doomed && /^[\w-]+$/.test(id)) {
      void rm(join(app.getPath('userData'), 'external-browser-profiles', id), { recursive: true, force: true }).catch(() => undefined)
    }
    const profiles = store.get('profiles').filter((p) => p.id !== id)
    store.set('profiles', profiles)
    ensureActiveProfile()
  })

  ipcMain.handle('profile:reorder', (_e, orderedIds: string[]) => {
    const byId = new Map(store.get('profiles').map((p) => [p.id, p]))
    const reordered = orderedIds.map((id) => byId.get(id)).filter(Boolean) as Profile[]
    store.set('profiles', reordered)
  })

  ipcMain.handle('profile:set-active', (_e, id: string) => {
    store.set('settings.activeProfileId', id)
  })

  ipcMain.handle('service:add', (_e, profileId: string, catalogId: string) => {
    const entry = getCatalogEntry(catalogId)
    if (!entry) throw new Error(tr('err.serviceNotFound'))
    const profiles = store.get('profiles')
    const profile = profiles.find((p) => p.id === profileId)
    if (!profile) throw new Error(tr('err.profileNotFound'))
    const instance: ServiceInstance = {
      instanceId: nanoid(10),
      catalogId,
      notificationsEnabled: entry.notifSupport !== 'none',
      order: profile.services.length
    }
    profile.services = [...profile.services, instance]
    store.set('profiles', profiles.map((p) => (p.id === profileId ? profile : p)))
    return instance
  })

  ipcMain.handle('service:remove', async (_e, profileId: string, instanceId: string) => {
    const profiles = store.get('profiles')
    const profile = profiles.find((p) => p.id === profileId)
    if (!profile) return
    profile.services = profile.services.filter((s) => s.instanceId !== instanceId)
    store.set('profiles', profiles.map((p) => (p.id === profileId ? profile : p)))
    purgeInstance(profileId, instanceId)
  })

  ipcMain.handle('service:update', (_e, profileId: string, instanceId: string, patch: Partial<ServiceInstance>) => {
    const profiles = store.get('profiles')
    const profile = profiles.find((p) => p.id === profileId)
    if (!profile) return
    // Los textos libres se acotan; vacíos, se quitan.
    const clean: Partial<ServiceInstance> = { ...patch }
    if ('customCss' in clean) clean.customCss = typeof clean.customCss === 'string' && clean.customCss.trim() ? clean.customCss.slice(0, MAX_CUSTOM_CSS) : undefined
    if ('group' in clean) clean.group = typeof clean.group === 'string' && clean.group.trim() ? clean.group.trim().slice(0, MAX_GROUP_NAME) : undefined
    profile.services = profile.services.map((s) => (s.instanceId === instanceId ? { ...s, ...clean } : s))
    store.set('profiles', profiles.map((p) => (p.id === profileId ? profile : p)))
    if ('customCss' in clean) refreshCustomCss(instanceId)
  })

  ipcMain.handle('service:reorder', (_e, profileId: string, orderedInstanceIds: string[]) => {
    const profiles = store.get('profiles')
    const profile = profiles.find((p) => p.id === profileId)
    if (!profile) return
    const byId = new Map(profile.services.map((s) => [s.instanceId, s]))
    // OJO: filtrar los ids desconocidos ANTES de armar el objeto — si se hiciera
    // filter(Boolean) después de un spread de "undefined" (...undefined) el
    // resultado es {} (un objeto, no undefined), que Boolean() no descarta: quedaba
    // un servicio corrupto sin instanceId/catalogId guardado en el perfil.
    profile.services = orderedInstanceIds
      .filter((id) => byId.has(id))
      .map((id, i) => ({ ...(byId.get(id) as ServiceInstance), order: i }))
    store.set('profiles', profiles.map((p) => (p.id === profileId ? profile : p)))
  })

  ipcMain.handle('service:clear-data', async (_e, profileId: string, instanceId: string, homeUrl: string) => {
    const partition = partitionFor(profileId, instanceId)
    const ses = session.fromPartition(partition)
    await ses.clearStorageData()
    await ses.clearCache()
    // Borrar los datos en disco no reinicia por sí solo lo que la página ya tiene
    // cargado en memoria (sigue "viéndose" logueada hasta que navega de nuevo). Para
    // servicios con vista nativa lo hacemos directamente aquí; para <webview> se lo
    // avisamos al renderer, que es quien tiene la referencia al elemento.
    if (nativeViews.hasNativeView(instanceId)) {
      nativeViews.resetNativeView(instanceId, homeUrl)
    }
    mainWindow?.webContents.send('service:data-cleared', instanceId, homeUrl)
  })

  ipcMain.handle('webview:register-partition', async (e, profileId: string, instanceId: string) => {
    await startupCleanupDone
    const priv = privateWinOf(e.sender)
    // En una ventana privada, siempre el perfil con el que se abrió.
    const profile = priv ? priv.profileId : profileId
    const partition = partitionFor(profile, instanceId, priv?.id)
    configurePartition(partition, profile, instanceId, priv?.id)
    priv?.partitions.add(partition)
    return partition
  })

  ipcMain.handle('webview:get-preload-path', () => {
    return pathToFileURL(join(__dirname, '../preload/webview.js')).toString()
  })

  // --- Vistas nativas (WebContentsView) para servicios que bloquean <webview> (Gmail, Outlook) ---
  ipcMain.handle('nativeview:create', async (_e, profileId: string, instanceId: string, url: string) => {
    await startupCleanupDone
    if (!mainWindow) return
    const partition = partitionFor(profileId, instanceId)
    configurePartition(partition, profileId, instanceId)
    const created = nativeViews.createNativeView(mainWindow, profileId, instanceId, partition, url, app.userAgentFallback)
    const contents = nativeViews.nativeViewContents(instanceId)
    if (created && contents) {
      attachZoom(contents, { profileId, instanceId }, true)
      forwardShortcuts(contents, true)
    }
  })

  ipcMain.on('nativeview:set-bounds', (_e, instanceId: string, bounds: { x: number; y: number; width: number; height: number }) => {
    nativeViews.setNativeViewBounds(instanceId, bounds)
  })

  ipcMain.on('nativeview:set-visible', (_e, instanceId: string, visible: boolean) => {
    // Si el foco estaba en la vista que se oculta, vuelve a la interfaz: si no, lo que se
    // escriba después iría a parar a una página que ya no se ve.
    const hadFocus = !visible && nativeViews.nativeViewContents(instanceId)?.isFocused()
    nativeViews.setNativeViewVisible(instanceId, visible)
    if (hadFocus) mainWindow?.webContents.focus()
  })

  ipcMain.on('nativeview:nav', (_e, instanceId: string, dir: string) => {
    if (dir === 'back' || dir === 'forward') nativeViews.navigateNativeView(instanceId, dir)
  })

  ipcMain.on('nativeview:reload', (_e, instanceId: string) => {
    nativeViews.reloadNativeView(instanceId)
  })

  ipcMain.on('zoom:change', (_e, target: unknown, action: unknown) => {
    if (action !== 'in' && action !== 'out' && action !== 'reset') return
    const { wcId, instanceId } = (target ?? {}) as { wcId?: unknown; instanceId?: unknown }
    if (typeof wcId === 'number') changeZoom({ wcId }, action)
    else if (typeof instanceId === 'string') changeZoom({ instanceId }, action)
  })

  ipcMain.on('nativeview:destroy', (_e, instanceId: string) => {
    if (mainWindow) nativeViews.destroyNativeView(mainWindow, instanceId)
  })

  ipcMain.on('nativeview:unread-update', (_e, instanceId: string, count: number) => {
    badge.setUnread(instanceId, count, mainWindow)
    mainWindow?.webContents.send('nativeview:unread-changed', instanceId, count)
  })

  ipcMain.on('nativeview:open-link', (e, url: string) => {
    sendOpenTab(url, metaForSession(e.sender.session))
  })


  ipcMain.on('unread:update', (e, instanceId: string, count: number) => {
    // Lo que pasa en una ventana privada no cuenta en la insignia ni en la bandeja.
    if (metaForSession(e.sender.session)?.privateWin !== undefined) return
    badge.setUnread(instanceId, count, mainWindow)
  })

  ipcMain.handle('shell:open-external', (_e, url: string) => {
    const safe = safeHttpUrl(url, true)
    if (safe) return shell.openExternal(safe)
  })

  ipcMain.handle('window:is-maximized', (e) => windowOf(e)?.isMaximized() ?? false)
  ipcMain.on('window:minimize', (e) => windowOf(e)?.minimize())
  ipcMain.on('window:toggle-maximize', (e) => {
    const win = windowOf(e)
    if (!win) return
    win.isMaximized() ? win.unmaximize() : win.maximize()
  })
  ipcMain.on('window:close', (e) => windowOf(e)?.close())
  ipcMain.handle('window:open-private', (_e, profileId: unknown, url: unknown) => {
    if (knownProfile(profileId)) openPrivateWindow(profileId, safeHttpUrl(url) ?? undefined)
  })
  ipcMain.on('app:quit', () => { isQuitting = true; app.quit() })

  ipcMain.handle('app:export-config', async () => {
    if (!mainWindow) return null
    const { filePath, canceled } = await dialog.showSaveDialog(mainWindow, {
      title: tr('dialog.export.title'),
      defaultPath: 'socialite-backup.json',
      filters: [{ name: 'JSON', extensions: ['json'] }]
    })
    if (canceled || !filePath) return null
    const fs = await import('fs/promises')
    await fs.writeFile(filePath, JSON.stringify(store.store, null, 2), 'utf-8')
    return filePath
  })

  ipcMain.handle('app:import-config', async () => {
    if (!mainWindow) return false
    const { filePaths, canceled } = await dialog.showOpenDialog(mainWindow, {
      title: tr('dialog.import.title'),
      defaultPath: backupDir(),
      filters: [{ name: 'JSON', extensions: ['json'] }],
      properties: ['openFile']
    })
    if (canceled || filePaths.length === 0) return false
    const fs = await import('fs/promises')
    const raw = await fs.readFile(filePaths[0], 'utf-8')
    const parsed = JSON.parse(raw) as AppState
    if (!parsed.profiles || !parsed.settings) throw new Error(tr('err.invalidFile'))
    store.set('profiles', parsed.profiles)
    // Una copia de seguridad es un archivo ajeno: solo se aceptan ajustes válidos y el
    // navegador externo no se importa nunca (acaba ejecutándose).
    const { externalBrowserPath: _skip, ...importedSettings } = sanitizeSettingsPatch(parsed.settings) as AppState['settings']
    store.set('settings', { ...getSettings(), ...importedSettings })
    setCustomShortcuts(getSettings().shortcuts ?? {})
    mainWindow.setAlwaysOnTop(!!getSettings().alwaysOnTop)
    if (Array.isArray(parsed.customServices)) {
      const valid = parsed.customServices.filter(
        (c) => c && typeof c.id === 'string' && c.id.startsWith('custom-') && typeof c.name === 'string' && safeHttpUrl(c.url)
      )
      if (valid.length) {
        const known = new Set(store.get('customServices').map((c) => c.id))
        store.set('customServices', [...store.get('customServices'), ...valid.filter((c) => !known.has(c.id))])
      }
    }
    ensureActiveProfile()
    return true
  })

  // --- Almacenamiento y caché ---
  ipcMain.handle('storage:usage', () => getStorageUsage())
  ipcMain.handle('storage:clear', async (_e, target?: { profileId: string; instanceId: string }) => {
    if (target === undefined) {
      await clearCaches(partitionSessions.values())
      return
    }
    // Una red concreta: solo si existe de verdad (no se crean sesiones con nombres arbitrarios).
    const exists = store.get('profiles').some((p) => p.id === target?.profileId && p.services.some((s) => s.instanceId === target?.instanceId))
    if (exists) await clearCaches([], { partition: partitionFor(target.profileId, target.instanceId) })
  })

  // --- Navegador: marcadores, historial, sugerencias, pestañas guardadas y descargas ---
  browserData.onBookmarksChanged(() => broadcast('browser:bookmarks-changed', browserData.listBookmarks()))
  browserData.onShortcutsChanged(() => broadcast('browser:shortcuts-changed', browserData.listShortcuts()))
  downloads.onDownloadsChanged((items) => broadcast('downloads:changed', items))
  const knownProfile = (id: unknown): id is string => typeof id === 'string' && store.get('profiles').some((p) => p.id === id)
  const text = (v: unknown, max = 2000): string => (typeof v === 'string' ? v.slice(0, max) : '')

  ipcMain.handle('browser:bookmarks', () => browserData.listBookmarks())
  ipcMain.handle('browser:bookmark-add', (_e, profileId: unknown, url: unknown, title: unknown, favicon: unknown) =>
    knownProfile(profileId) ? browserData.addBookmark(profileId, text(url), text(title, 300), text(favicon) || undefined) : null
  )
  ipcMain.handle('browser:bookmark-update', (_e, id: unknown, patch: unknown) => {
    if (typeof id === 'string' && patch && typeof patch === 'object') browserData.updateBookmark(id, patch as { title?: unknown; url?: unknown })
  })
  ipcMain.handle('browser:bookmark-remove', (_e, id: unknown) => {
    if (typeof id === 'string') browserData.removeBookmark(id)
  })
  ipcMain.handle('browser:bookmarks-import', async (_e, profileId: unknown) => {
    if (!mainWindow || !knownProfile(profileId)) return 0
    const { filePaths, canceled } = await dialog.showOpenDialog(mainWindow, {
      title: tr('dialog.bookmarksImport.title'),
      filters: [{ name: 'HTML', extensions: ['html', 'htm'] }],
      properties: ['openFile']
    })
    if (canceled || filePaths.length === 0) return 0
    const fs = await import('fs/promises')
    if ((await fs.stat(filePaths[0])).size > 20 * 1024 * 1024) return 0
    return browserData.importBookmarks(profileId, await fs.readFile(filePaths[0], 'utf-8'))
  })
  ipcMain.handle('browser:bookmarks-export', async (_e, profileId: unknown) => {
    if (!mainWindow || !knownProfile(profileId)) return false
    const { filePath, canceled } = await dialog.showSaveDialog(mainWindow, {
      title: tr('dialog.bookmarksExport.title'),
      defaultPath: 'socialite-bookmarks.html',
      filters: [{ name: 'HTML', extensions: ['html'] }]
    })
    if (canceled || !filePath) return false
    const fs = await import('fs/promises')
    await fs.writeFile(filePath, browserData.exportBookmarks(profileId), 'utf-8')
    return true
  })

  // Accesos de la pestaña nueva, iconos de los sitios y fondo.
  ipcMain.handle('browser:shortcuts', () => browserData.listShortcuts())
  ipcMain.handle('browser:shortcut-add', (_e, profileId: unknown, url: unknown, title: unknown, favicon: unknown) =>
    knownProfile(profileId) ? browserData.addShortcut(profileId, text(url), text(title, 100), text(favicon) || undefined) : null
  )
  ipcMain.handle('browser:shortcut-update', (_e, id: unknown, patch: unknown) => {
    if (typeof id === 'string' && patch && typeof patch === 'object') browserData.updateShortcut(id, patch as { title?: unknown; url?: unknown })
  })
  ipcMain.handle('browser:shortcut-remove', (_e, id: unknown) => {
    if (typeof id === 'string') browserData.removeShortcut(id)
  })
  ipcMain.handle('browser:shortcut-move', (_e, id: unknown, targetId: unknown) => {
    if (typeof id === 'string' && typeof targetId === 'string') browserData.moveShortcut(id, targetId)
  })
  ipcMain.on('browser:favicon', (_e, pageUrl: unknown, icon: unknown) => browserData.recordFavicon(text(pageUrl), text(icon)))
  ipcMain.handle('browser:favicons', () => browserData.listFavicons())

  const bgFile = (ext: string): string => join(app.getPath('userData'), `newtab-background.${ext}`)
  const removeBackgroundFiles = async (): Promise<void> => {
    await Promise.all(NEWTAB_IMAGE_EXTS.map((ext) => rm(bgFile(ext), { force: true }).catch(() => undefined)))
  }
  ipcMain.handle('newtab:get-background', async () => {
    const fs = await import('fs/promises')
    for (const ext of NEWTAB_IMAGE_EXTS) {
      try {
        const data = await fs.readFile(bgFile(ext))
        const mime = ext === 'jpg' ? 'jpeg' : ext
        return `data:image/${mime};base64,${data.toString('base64')}`
      } catch {
        /* no hay imagen con esta extensión */
      }
    }
    return null
  })
  ipcMain.handle('newtab:pick-background', async () => {
    if (!mainWindow) return null
    const { filePaths, canceled } = await dialog.showOpenDialog(mainWindow, {
      title: tr('dialog.background.title'),
      filters: [{ name: tr('dialog.background.filter'), extensions: NEWTAB_IMAGE_EXTS }],
      properties: ['openFile']
    })
    if (canceled || filePaths.length === 0) return null
    const fs = await import('fs/promises')
    const ext = filePaths[0].split('.').pop()?.toLowerCase() ?? ''
    if (!NEWTAB_IMAGE_EXTS.includes(ext) || (await fs.stat(filePaths[0])).size > NEWTAB_IMAGE_MAX_BYTES) return null
    await removeBackgroundFiles()
    await fs.copyFile(filePaths[0], bgFile(ext))
    store.set('settings.newTabBg', 'image')
    const mime = ext === 'jpg' ? 'jpeg' : ext
    return `data:image/${mime};base64,${(await fs.readFile(bgFile(ext))).toString('base64')}`
  })
  ipcMain.handle('newtab:remove-background', async () => {
    await removeBackgroundFiles()
    if (getSettings().newTabBg === 'image') store.set('settings.newTabBg', 'default')
  })

  ipcMain.on('browser:visit', (_e, profileId: unknown, url: unknown, title: unknown) => {
    if (getSettings().saveHistory && knownProfile(profileId)) browserData.recordVisit(profileId, text(url), text(title, 300))
  })
  ipcMain.on('browser:visit-title', (_e, profileId: unknown, url: unknown, title: unknown) => {
    if (getSettings().saveHistory && knownProfile(profileId)) browserData.updateVisitTitle(profileId, text(url), text(title, 300))
  })
  ipcMain.handle('browser:history', (_e, profileId: unknown, query: unknown, limit: unknown, host: unknown) =>
    knownProfile(profileId) ? browserData.listHistory(profileId, text(query, 200), Math.min(Number(limit) || 300, 1000), typeof host === 'string' && host ? host.slice(0, 255) : undefined) : []
  )
  // Devuelven lo borrado: la interfaz lo cuenta y ofrece deshacer.
  ipcMain.handle('browser:history-delete', (_e, ids: unknown) =>
    Array.isArray(ids) ? browserData.deleteHistory(ids.filter((x): x is string => typeof x === 'string').slice(0, 5000)) : []
  )
  ipcMain.handle('browser:history-delete-host', (_e, profileId: unknown, host: unknown) =>
    knownProfile(profileId) && typeof host === 'string' && host ? browserData.deleteHistoryHost(profileId, host.slice(0, 255)) : []
  )
  ipcMain.handle('browser:history-restore', (_e, profileId: unknown, entries: unknown) => {
    if (knownProfile(profileId) && Array.isArray(entries)) browserData.restoreHistory(profileId, entries.slice(0, 5000))
  })
  ipcMain.handle('browser:history-clear', (_e, profileId: unknown, since: unknown) =>
    profileId === null || knownProfile(profileId) ? browserData.clearHistory(profileId, Math.max(0, Number(since) || 0)) : 0
  )
  ipcMain.handle('browser:top-sites', (_e, profileId: unknown) => (knownProfile(profileId) ? browserData.topSites(profileId, 8) : []))
  ipcMain.handle('browser:suggest-local', (_e, profileId: unknown, query: unknown) =>
    knownProfile(profileId) ? browserData.suggestLocal(profileId, text(query, 200)) : []
  )
  ipcMain.handle('browser:suggest-remote', (_e, query: unknown) => {
    const { searchSuggestions, searchEngine } = getSettings()
    return searchSuggestions ? remoteSuggestions(searchEngine, text(query, 200)) : []
  })
  ipcMain.handle('browser:session-get', () => browserData.getSession())
  ipcMain.on('browser:session-save', (_e, tabs: unknown) => browserData.saveSession(tabs))
  ipcMain.on('browser:view-active', (e, active: unknown) => {
    browserViewActive.set(e.sender.id, active === true)
  })
  // Mientras se graba un atajo nuevo en Ajustes, las teclas llegan a la página.
  ipcMain.on('shortcut:pause', (_e, paused: unknown) => setShortcutsPaused(paused === true))
  ipcMain.handle('backup:open-folder', () => openBackupFolder())
  ipcMain.handle('metrics:get', () => collectMetrics(
    (wc) => {
      const meta = metaForSession(wc.session)
      return meta ? { profileId: meta.profileId, instanceId: meta.instanceId, free: isFreeBrowserInstance(meta.instanceId) } : undefined
    },
    nativeViews.listNativeViews()
  ))
  // Al cerrarse la última pestaña privada del perfil, su sesión (en memoria) se vacía.
  ipcMain.handle('browser:end-private', async (_e, profileId: unknown) => {
    if (!knownProfile(profileId)) return
    const ses = session.fromPartition(partitionFor(profileId, PRIVATE_TAB_INSTANCE_ID))
    await Promise.all([ses.clearStorageData(), ses.clearCache(), ses.closeAllConnections()]).catch(() => undefined)
  })
  // Cookies y datos de sitios de las pestañas de navegador de todos los perfiles.
  ipcMain.handle('browser:clear-site-data', async () => {
    for (const p of store.get('profiles')) {
      const ses = session.fromPartition(partitionFor(p.id, BROWSER_TAB_INSTANCE_ID))
      await Promise.all([ses.clearStorageData(), ses.clearCache()]).catch(() => undefined)
    }
  })

  ipcMain.handle('downloads:list', () => downloads.listDownloads())
  ipcMain.handle('downloads:open', (_e, id: unknown) => typeof id === 'string' && downloads.openDownload(id))
  ipcMain.handle('downloads:show', (_e, id: unknown) => typeof id === 'string' && downloads.showDownload(id))
  ipcMain.handle('downloads:cancel', (_e, id: unknown) => typeof id === 'string' && downloads.cancelDownload(id))
  ipcMain.handle('downloads:remove', (_e, id: unknown) => typeof id === 'string' && downloads.removeDownload(id))
  ipcMain.handle('downloads:clear', () => downloads.clearFinishedDownloads())
  ipcMain.handle('downloads:pick-folder', async () => {
    if (!mainWindow) return null
    const { filePaths, canceled } = await dialog.showOpenDialog(mainWindow, { title: tr('dialog.downloadFolder.title'), properties: ['openDirectory', 'createDirectory'] })
    if (canceled || filePaths.length === 0) return null
    store.set('settings.downloadFolder', filePaths[0])
    return filePaths[0]
  })

  ipcMain.handle('catalog:get', () => CATALOG)
  ipcMain.handle('icons:get-all', () => getAllServiceIcons())

  // --- Sitios personalizados (redes/páginas que no están en el catálogo curado) ---
  ipcMain.handle('customService:add', async (_e, data: { name: string; url: string }) => {
    const name = data.name.trim()
    if (!name) throw new Error(tr('err.nameRequired'))
    const rawUrl = data.url.trim()
    if (!rawUrl) throw new Error(tr('err.urlRequired'))
    const url = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`
    let domain: string
    try {
      domain = new URL(url).hostname
    } catch {
      throw new Error(tr('err.urlInvalid'))
    }
    // Un color estable a partir del dominio, para que cada sitio personalizado se vea
    // distinto sin tener que pedirle uno al usuario (mantiene el formulario simple).
    const palette = ['#6C5CE7', '#00B894', '#0984E3', '#E17055', '#D63031', '#0097E6', '#E84393', '#00A8A8', '#F0932B', '#575FCF']
    let hash = 0
    for (const ch of domain) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0
    const entry: CatalogService = {
      id: `custom-${nanoid(8)}`,
      name,
      url,
      domain,
      category: 'Personalizado',
      color: palette[hash % palette.length],
      notifSupport: 'good',
    }
    // El icono se descarga antes de devolver el sitio, para que ya aparezca con él.
    await ensureServiceIcon(entry)
    const customServices = [...store.get('customServices'), entry]
    store.set('customServices', customServices)
    return entry
  })

  // Borra un sitio personalizado del todo: de la lista y de todos los perfiles donde
  // estuviera añadido (con sus sesiones, badges y vistas nativas).
  ipcMain.handle('customService:remove', async (_e, catalogId: string) => {
    if (!catalogId.startsWith('custom-')) return
    const profiles = store.get('profiles')
    for (const profile of profiles) {
      for (const inst of profile.services.filter((s) => s.catalogId === catalogId)) {
        purgeInstance(profile.id, inst.instanceId)
      }
      profile.services = profile.services.filter((s) => s.catalogId !== catalogId)
    }
    store.set('profiles', profiles)
    store.set('customServices', store.get('customServices').filter((c) => c.id !== catalogId))
  })

  // --- Extensiones (bloqueadores de anuncios y similares) ---
  ipcMain.handle('extensions:list', () => store.get('extensions'))

  ipcMain.handle('extensions:scan', () => extensions.scanInstalledExtensions())

  ipcMain.handle('extensions:add-detected', async (_e, detected: DetectedExtension) => {
    const entry = await extensions.addDetectedExtension(detected)
    await resyncAllExtensions()
    return entry
  })

  ipcMain.handle('extensions:add-unpacked', async () => {
    if (!mainWindow) return null
    const { filePaths, canceled } = await dialog.showOpenDialog(mainWindow, {
      title: tr('dialog.loadExt.title'),
      properties: ['openDirectory']
    })
    if (canceled || filePaths.length === 0) return null
    const entry = await extensions.addExtensionFromPath(filePaths[0])
    await resyncAllExtensions()
    return entry
  })

  ipcMain.handle('extensions:add-xpi', async () => {
    if (!mainWindow) return null
    const { filePaths, canceled } = await dialog.showOpenDialog(mainWindow, {
      title: tr('dialog.loadXpi.title'),
      filters: [{ name: tr('dialog.loadXpi.filter'), extensions: ['xpi', 'zip'] }],
      properties: ['openFile']
    })
    if (canceled || filePaths.length === 0) return null
    const entry = await extensions.addExtensionFromXpi(filePaths[0])
    await resyncAllExtensions()
    return entry
  })

  ipcMain.handle('extensions:add-store', async (_e, input: unknown) => {
    if (typeof input !== 'string' || input.length > 500) throw new Error(tr('err.extStoreId'))
    const entry = await extensions.addExtensionFromStore(input)
    await resyncAllExtensions()
    return entry
  })

  ipcMain.handle('extensions:set-scope', async (_e, id: string, scope: ExtensionScope) => {
    extensions.setExtensionScope(id, scope)
    await resyncAllExtensions()
  })

  ipcMain.handle('extensions:remove', async (_e, id: string) => {
    extensions.removeExtension(id)
    await resyncAllExtensions()
  })

  ipcMain.handle('extensions:toggle', async (_e, id: string, enabled: boolean) => {
    extensions.toggleExtension(id, enabled)
    await resyncAllExtensions()
  })

  // --- Navegador externo real, para inicios de sesión que Google/Microsoft bloquean
  // dentro de un navegador embebido (ver launchAppModeBrowser más arriba) ---
  ipcMain.handle('browser:detect-installed', () => detectInstalledBrowsers())

  ipcMain.handle('browser:pick-custom', async () => {
    if (!mainWindow) return null
    const { filePaths, canceled } = await dialog.showOpenDialog(mainWindow, {
      title: tr('dialog.pickBrowser.title'),
      properties: ['openFile']
    })
    if (canceled || filePaths.length === 0) return null
    setPickedBrowserPath(filePaths[0])
    return filePaths[0]
  })

  ipcMain.on('service:login-external-browser', (_e, profileId: string, url: string) => {
    launchAppModeBrowser(profileId, url)
  })

  updater.registerUpdaterIpc(() => mainWindow, () => { isQuitting = true })
  registerTabSleepIpc(() => mainWindow)
}

function registerGlobalShortcuts(): void {
  globalShortcut.register('CommandOrControl+Shift+Space', () => {
    if (!mainWindow) return
    if (mainWindow.isVisible() && mainWindow.isFocused()) {
      mainWindow.hide()
    } else {
      showWindow('global-shortcut')
    }
  })
}

// Solo una instancia a la vez: además de ser confuso tener varios iconos en la
// bandeja, dos procesos escribiendo a la vez sobre la misma sesión de Chromium en disco
// (mismo perfil de WhatsApp/Gmail/etc) puede corromperla y causar cierres de sesión
// o comportamientos erráticos sin motivo aparente.
function startApp(): void {
  // Abierta sin la opción de X11 en una sesión Wayland (terminal, AppImage suelto): se
  // vuelve a abrir con ella. El lanzador y el autoarranque ya la llevan.
  if (needsX11Restart(process.platform, process.env, process.argv, app.isPackaged)) {
    spawn(process.env.APPIMAGE || process.execPath, [...process.argv.slice(1), X11_ARG], { detached: true, stdio: 'inherit' }).unref()
    app.exit(0)
    return
  }
  const gotSingleInstanceLock = app.requestSingleInstanceLock() && !anotherInstanceIsAlive()

  if (!gotSingleInstanceLock) {
    app.releaseSingleInstanceLock()
    app.quit()
  } else {
    writeOwnPidFile()
    installCrashLogging()
    app.on('second-instance', () => showWindow('second-instance'))

    app.whenReady().then(async () => {
      app.userAgentFallback = sanitizedUserAgent()
      // Sin esto, en Windows las notificaciones salen con otro nombre y no se pueden activar al pulsarlas.
      if (process.platform === 'win32') app.setAppUserModelId('com.socialite.app')
      ensureActiveProfile()
      // Limpieza de caché y de restos de redes borradas, en paralelo a abrir la ventana. Las
      // redes esperan a que acabe (máx. 8 s) antes de abrir su sesión.
      let cleanupRunning = true
      startupCleanupDone = Promise.race([
        startupCleanup(getSettings().cacheLimitMB, store.get('profiles'), BROWSER_TAB_INSTANCE_ID, () => cleanupRunning, store.get('removedPartitions') ?? []).catch((err) =>
          console.warn('[Socialite] limpieza de caché:', err)
        ),
        new Promise((resolve) => setTimeout(resolve, 8000))
      ]).then(() => {
        cleanupRunning = false
      })
      applyLoginItemSettings()
      composited = await hasCompositor()
      watchSystemColors(() => broadcast('system-colors:changed'))
      if (!composited) console.info('[Socialite] sin compositor: ventana opaca y esquinas rectas')
      createWindow()
      createTray()
      registerIpc()
      registerGlobalShortcuts()
      setCustomShortcuts(getSettings().shortcuts ?? {})
      initCustomCss((id) => store.get('profiles').flatMap((p) => p.services).find((s) => s.instanceId === id)?.customCss ?? '')
      startBackups()
      migrateInlineCustomIcons()
      onServiceIconsChanged(() => broadcast('icons:changed'))
      void syncServiceIcons()
      // Reintenta cada 15 min por si se añadió una red sin conexión.
      setInterval(() => void syncServiceIcons(), 15 * 60_000).unref()
      updater.startAutoUpdateChecks()
      if (configRecovery) {
        logError('config', `archivo dañado apartado en ${configRecovery.kept}; copia usada: ${configRecovery.restored ?? 'ninguna'}`)
        const options: Electron.MessageBoxOptions = {
          type: 'warning',
          title: 'Socialite',
          message: tr('config.damaged'),
          detail: `${configRecovery.restored ? tr('config.restored', { date: configRecovery.restored.slice(17, 27) }) : tr('config.reset')}\n\n${configRecovery.kept}`
        }
        // Sobre la ventana cuando aparezca (suelto quedaba detrás); en la bandeja, suelto.
        if (process.argv.includes(HIDDEN_ARG)) void dialog.showMessageBox(options)
        else mainWindow?.once('show', () => mainWindow && void dialog.showMessageBox(mainWindow, options))
      }

      app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) createWindow()
        else showWindow('activate')
      })
    })

    app.on('before-quit', () => { isQuitting = true })

    app.on('will-quit', () => {
      browserData.flushBrowserData()
      globalShortcut.unregisterAll()
      removeOwnPidFile()
    })

    app.on('window-all-closed', () => {
      if (process.platform !== 'darwin') app.quit()
    })
  }
}

// "socialite --update" se queda en la terminal: ni ventana, ni bandeja, ni candado de
// instancia única (la app puede estar abierta mientras tanto).
if (process.platform === 'linux' && process.argv.includes(UPDATE_ARG)) {
  app.disableHardwareAcceleration()
  void app
    .whenReady()
    .then(() => updater.runUpdateCommand())
    .catch((err) => {
      console.error(err)
      return 1
    })
    .then((code) => app.exit(code))
} else {
  startApp()
}
