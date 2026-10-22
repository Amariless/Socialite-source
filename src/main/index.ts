import { app, BrowserWindow, Tray, Menu, ipcMain, session, shell, dialog, nativeImage, globalShortcut, nativeTheme, desktopCapturer, net } from 'electron'
import type { Session } from 'electron'
import { join } from 'path'
import { pathToFileURL } from 'url'
import { existsSync, readFileSync, writeFileSync, unlinkSync, readlinkSync } from 'fs'
import { spawn } from 'child_process'
import { rm } from 'fs/promises'
import { is } from './is'
import store, { ensureActiveProfile } from './store'
import { isTrackerUrl } from './trackerBlocklist'
import { CATALOG, getCatalogEntry, registerCustomCatalog } from '../shared/catalog'
import type { AppState, Profile, ServiceInstance, DetectedExtension, CatalogService } from '../shared/types'
import { BROWSER_TAB_INSTANCE_ID, DEFAULT_SETTINGS } from '../shared/types'
import { nanoid } from 'nanoid'
import * as badge from './badge'
import * as extensions from './extensions'
import * as nativeViews from './nativeViews'
import { attachContextMenu } from './contextMenu'
import { detectInstalledBrowsers } from './browserDetect'
import * as updater from './updater'

let mainWindow: BrowserWindow | null = null
let tray: Tray | null = null
let isQuitting = false
const partitionSessions = new Map<string, Session>()

function broadcastState(): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('state:changed', store.store as AppState)
  }
}

nativeViews.setGuestFocusHandler((profileId, instanceId) => handleGuestFocus(profileId, instanceId))
// electron-store relee y parsea el JSON del disco en cada get(); los ajustes se consultan
// por cada petición de red (bloqueo de rastreadores, permisos), así que se guardan en
// memoria y se refrescan solo cuando cambian.
let settingsCache = store.get('settings')
store.onDidChange('settings', (next) => {
  if (next) settingsCache = next
})
function getSettings(): typeof settingsCache {
  return settingsCache
}

registerCustomCatalog(store.get('customServices'))
store.onDidAnyChange(() => {
  registerCustomCatalog(store.get('customServices'))
  broadcastState()
})

function partitionFor(profileId: string, instanceId: string): string {
  return `persist:${profileId}__${instanceId}`
}

// Solo http(s) llega a pestañas, al navegador del sistema o a un proceso hijo: una página
// no puede mandarnos `file://`, `smb://` ni protocolos del sistema con un enlace. mailto:
// se permite solo para abrirlo con el gestor de correo del sistema.
function safeHttpUrl(raw: unknown, allowMailto = false): string | null {
  if (typeof raw !== 'string') return null
  try {
    const u = new URL(raw)
    if (u.protocol === 'http:' || u.protocol === 'https:') return u.toString()
    if (allowMailto && u.protocol === 'mailto:') return u.toString()
  } catch {
    /* URL inválida */
  }
  return null
}

function metaCatalogId(profileId: string, instanceId: string): string | undefined {
  return store.get('profiles').find((p) => p.id === profileId)?.services.find((x) => x.instanceId === instanceId)?.catalogId
}

function sendOpenTab(raw: unknown): void {
  const url = safeHttpUrl(raw)
  if (url) mainWindow?.webContents.send('browser:open-tab', url)
}

// Borra todo rastro de una red en un perfil: sesión (cookies, IndexedDB, caché), vista
// nativa, insignia y registros internos. Antes solo se quitaba de la lista y los datos
// de sesión se quedaban en disco.
function purgeInstance(profileId: string, instanceId: string): void {
  badge.removeInstance(instanceId)
  badge.setUnread(instanceId, 0, mainWindow)
  const partition = partitionFor(profileId, instanceId)
  partitionSessions.delete(partition)
  partitionMeta.delete(partition)
  extensions.forgetSession(partition)
  if (mainWindow && nativeViews.hasNativeView(instanceId)) nativeViews.destroyNativeView(mainWindow, instanceId)
  const ses = session.fromPartition(partition)
  void Promise.all([ses.clearStorageData(), ses.clearCache()]).catch(() => undefined)
}

// Último ejecutable elegido a mano con el selector de archivos (ver browser:pick-custom).
let pickedBrowserPath: string | null = null

// Solo se aceptan ajustes conocidos y del tipo correcto. `externalBrowserPath` acaba en
// un spawn(), así que además tiene que ser un navegador detectado o uno elegido por el
// usuario con el selector: la interfaz no puede escribir una ruta cualquiera.
function sanitizeSettingsPatch(raw: unknown): Partial<AppState['settings']> {
  const out: Record<string, unknown> = {}
  if (!raw || typeof raw !== 'object') return out
  const defaults = DEFAULT_SETTINGS as unknown as Record<string, unknown>
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!(key in defaults)) continue
    if (key === 'activeProfileId') {
      if (value === null || (typeof value === 'string' && store.get('profiles').some((p) => p.id === value))) out[key] = value
      continue
    }
    if (key === 'externalBrowserPath') {
      const allowed = new Set([...detectInstalledBrowsers().map((b) => b.path), ...(pickedBrowserPath ? [pickedBrowserPath] : [])])
      if (value === '' || (typeof value === 'string' && allowed.has(value))) out[key] = value
      continue
    }
    if (typeof value === typeof defaults[key] && (typeof value !== 'object' || value === null || !Array.isArray(value))) out[key] = value
  }
  return out as Partial<AppState['settings']>
}

// Descarga el favicon de un sitio y lo devuelve como data URL, para guardarlo junto al
// sitio personalizado: así el icono sigue ahí sin internet (antes se pedía a Google
// cada vez que se abría la app y desaparecía si no había conexión).
async function fetchIconDataUrl(domain: string, siteUrl: string): Promise<string | undefined> {
  const candidates = [
    `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=128`,
    new URL('/favicon.ico', siteUrl).toString()
  ]
  for (const src of candidates) {
    try {
      const res = await net.fetch(src, { signal: AbortSignal.timeout(8000) })
      if (!res.ok) continue
      const buf = Buffer.from(await res.arrayBuffer())
      const img = nativeImage.createFromBuffer(buf)
      // Google devuelve un globo genérico pequeño cuando no tiene el icono real.
      if (img.isEmpty() || img.getSize().width < 32) continue
      return `data:image/png;base64,${img.toPNG().toString('base64')}`
    } catch {
      /* sin conexión o sitio caído: probamos el siguiente */
    }
  }
  return undefined
}

// Sitios personalizados que se crearon sin conexión (o antes de existir esta función)
// y todavía no tienen su icono guardado: se reintenta al arrancar.
async function cacheMissingCustomIcons(): Promise<void> {
  const list = store.get('customServices')
  let changed = false
  const next = await Promise.all(
    list.map(async (c) => {
      if (c.iconDataUrl) return c
      const iconDataUrl = await fetchIconDataUrl(c.domain, c.url)
      if (!iconDataUrl) return c
      changed = true
      return { ...c, iconDataUrl }
    })
  )
  if (changed) store.set('customServices', next)
}

// Atajos "de navegador" (Ctrl+T, Ctrl+W...) reconocidos tanto si el foco está en la
// propia app como dentro de un <webview> (ver el porqué del segundo caso en
// did-attach-webview, más abajo). Centralizado en un solo sitio para no tener dos
// listas de combinaciones que se puedan desincronizar.
function browserShortcutFromInput(input: Electron.Input): string | null {
  if (input.type !== 'keyDown') return null
  const cmd = input.control || input.meta
  const key = input.key.toLowerCase()
  if (cmd && key === 't' && !input.shift) return 'new-tab'
  if (cmd && key === 't' && input.shift) return 'reopen-tab'
  if (cmd && key === 'w') return 'close-tab'
  if (cmd && key === 'l') return 'focus-address'
  if (cmd && key === 'r') return 'reload'
  if (cmd && key === 'tab' && !input.shift) return 'next-tab'
  if (cmd && key === 'tab' && input.shift) return 'prev-tab'
  // Alt+1..9 salta a la N-ésima red del perfil (Ctrl+1..9 lo usan muchas webs, p.ej. Slack).
  if (input.alt && !cmd && !input.shift && /^[1-9]$/.test(key)) return `service-${key}`
  if (cmd && key === 'f') return 'find'
  if (cmd && (key === '=' || key === '+')) return 'zoom-in'
  if (cmd && key === '-') return 'zoom-out'
  if (cmd && key === '0') return 'zoom-reset'
  if (input.alt && key === 'arrowleft') return 'back'
  if (input.alt && key === 'arrowright') return 'forward'
  return null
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
const TRUSTED_ONLY_PERMISSIONS = ['media']

// profileId/instanceId de cada sesión creada, para poder ir "hacia atrás" desde un
// webContents (p.ej. cuando gana el foco por un clic en una notificación) hasta saber
// qué red y qué perfil es — sin tener que parsear la cadena de la partición, que podría
// ser ambigua si algún id generado contuviera el separador "__".
const partitionMeta = new Map<string, { profileId: string; instanceId: string }>()

function metaForSession(ses: Session): { profileId: string; instanceId: string } | null {
  for (const [partition, meta] of partitionMeta) {
    if (partitionSessions.get(partition) === ses) return meta
  }
  return null
}

// Configura filtrado de rastreadores + permisos + extensiones por partición, una sola vez por partición.
function configurePartition(partition: string, profileId: string, instanceId: string): void {
  if (partitionSessions.has(partition)) return
  const ses = session.fromPartition(partition)
  partitionSessions.set(partition, ses)
  partitionMeta.set(partition, { profileId, instanceId })
  const isAdHocBrowserTab = instanceId === BROWSER_TAB_INSTANCE_ID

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
      callback(isNotificationAllowedForInstance(instanceId))
      return
    }
    if (TRUSTED_ONLY_PERMISSIONS.includes(permission)) {
      callback(originAllowed(details.requestingUrl))
      return
    }
    callback(ALWAYS_ALLOWED_PERMISSIONS.includes(permission))
  })

  ses.setPermissionCheckHandler((_webContents, permission, requestingOrigin) => {
    if (permission === 'notifications') return isNotificationAllowedForInstance(instanceId)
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
        buttons: ['Compartir pantalla', 'Cancelar'],
        defaultId: 1,
        cancelId: 1,
        title: 'Compartir pantalla',
        message: `${getCatalogEntry(metaCatalogId(profileId, instanceId) ?? '')?.name ?? 'Una red'} quiere compartir tu pantalla`,
        detail: 'Se compartirá la pantalla principal completa, con su audio.'
      }
      const { response } = mainWindow ? await dialog.showMessageBox(mainWindow, options) : await dialog.showMessageBox(options)
      if (response !== 0) return callback({})
      const sources = await desktopCapturer.getSources({ types: ['screen'] })
      callback(sources[0] ? { video: sources[0], audio: 'loopback' } : {})
    } catch {
      callback({})
    }
  })

  ses.setUserAgent(app.userAgentFallback)

  extensions.syncExtensionsForSession(partition, ses).catch((err) => console.warn('[Socialite] sync extensiones:', err))
}

async function resyncAllExtensions(): Promise<void> {
  for (const [partition, ses] of partitionSessions) {
    await extensions.syncExtensionsForSession(partition, ses)
  }
}

function isWithinDnd(): boolean {
  const { dnd } = getSettings()
  if (!dnd.enabled) return false
  const now = new Date()
  const cur = now.getHours() * 60 + now.getMinutes()
  const [sh, sm] = dnd.start.split(':').map(Number)
  const [eh, em] = dnd.end.split(':').map(Number)
  const start = sh * 60 + sm
  const end = eh * 60 + em
  if (start === end) return false
  if (start < end) return cur >= start && cur < end
  return cur >= start || cur < end // cruza medianoche
}

// El user-agent por defecto de Electron trae de más: además de " Electron/x.y.z" al
// final, inserta "<nombre-de-la-app>/<versión>" (p.ej. "socialite/0.1.0") justo antes
// de "Chrome/…". Sitios como WhatsApp Web parsean el UA esperando el formato exacto de
// Chrome real y ese token de más rompe su detección, mostrando avisos de "actualiza tu
// navegador" o dejando la app colgada en la carga inicial. En vez de intentar "limpiar"
// tokens conocidos uno a uno (fragil: cambia de mayúsculas, de orden…), reconstruimos un
// user-agent de Chrome de libro desde cero, usando solo el SO real y la versión de
// Chrome real que trae el Electron instalado.
function sanitizedUserAgent(): string {
  const raw = session.defaultSession.getUserAgent()
  const osInfo = raw.match(/^Mozilla\/5\.0 \(([^)]+)\)/)?.[1] ?? 'X11; Linux x86_64'
  const chromeVersion = raw.match(/Chrome\/(\S+)/)?.[1] ?? '130.0.0.0'
  return `Mozilla/5.0 (${osInfo}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${chromeVersion} Safari/537.36`
}

function applyLoginItemSettings(): void {
  const { startAtLogin } = getSettings()
  if (process.platform === 'linux') return // manejar autostart en Linux vía .desktop queda fuera del MVP
  app.setLoginItemSettings({ openAtLogin: startAtLogin, openAsHidden: true })
}

// En dev corremos directo desde la carpeta del proyecto (build/icon-256.png existe ahí
// mismo); en el paquete instalado (pacman/AppImage/deb) esa carpeta no viaja con la app
// — por eso el icono de la bandeja se veía en blanco. electron-builder copia una copia a
// resources/ vía "extraResources" (ver package.json), y la buscamos ahí cuando corresponde.
function iconPath(): string {
  if (app.isPackaged) return join(process.resourcesPath, 'icon-256.png')
  return join(__dirname, '../../build/icon-256.png')
}

// Google (y Microsoft) bloquean el inicio de sesión dentro de navegadores embebidos
// como Electron — es una política antiphishing deliberada, no algo que se arregle
// imitando mejor a Chrome. La única forma legítima de que acepten el login es que sea
// un navegador de verdad. Por eso, para esto en concreto, lanzamos un navegador
// Chromium real instalado en el sistema (Brave, Chrome, Edge...) en "modo app" (sin
// barra de direcciones ni pestañas, como si fuera una ventana nativa más), con un
// perfil propio por cada perfil de Socialite — así la sesión de Google queda guardada
// y compartida dentro de ese mismo perfil, sin tocar tu navegador normal para nada.
function resolveExternalBrowserPath(): string | null {
  const configured = getSettings().externalBrowserPath
  if (configured && existsSync(configured)) return configured
  return detectInstalledBrowsers()[0]?.path ?? null
}

function launchAppModeBrowser(profileId: string, rawUrl: string): void {
  const url = safeHttpUrl(rawUrl)
  // El id de perfil acaba en una ruta del disco: solo vale uno que de verdad exista.
  if (!url || !store.get('profiles').some((p) => p.id === profileId)) return
  const browserPath = resolveExternalBrowserPath()
  if (!browserPath) {
    dialog.showErrorBox(
      'No encontré ningún navegador',
      'No detecté Chrome, Brave, Edge, Vivaldi, Opera ni Chromium instalados. Instala uno, o elegilo a mano en Ajustes → General.'
    )
    return
  }
  const profileDir = join(app.getPath('userData'), 'external-browser-profiles', profileId)
  const child = spawn(browserPath, [`--app=${url}`, `--user-data-dir=${profileDir}`], { detached: true, stdio: 'ignore' })
  child.unref()
}

function createTray(): void {
  const icon = nativeImage.createFromPath(iconPath()).resize({ width: 32, height: 32 })
  tray = new Tray(icon)
  tray.setToolTip('Socialite')
  const menu = Menu.buildFromTemplate([
    { label: 'Abrir Socialite', click: () => showWindow('tray-menu') },
    { type: 'separator' },
    {
      label: 'No molestar',
      type: 'checkbox',
      checked: getSettings().dnd.enabled,
      click: (item) => {
        store.set('settings.dnd.enabled', item.checked)
      }
    },
    { type: 'separator' },
    { label: 'Salir', click: () => { isQuitting = true; app.quit() } }
  ])
  tray.setContextMenu(menu)
  tray.on('click', () => showWindow('tray-click'))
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

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 980,
    minHeight: 620,
    show: false,
    frame: false,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#111218' : '#ffffff',
    icon: iconPath(),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      webviewTag: true,
      spellcheck: getSettings().spellcheck
    }
  })

  Menu.setApplicationMenu(null)

  // Sin esto, Chromium limita agresivamente los timers de cualquier <webview> que no
  // esté visible (aunque siga "abierto" de fondo, incluida la ventana minimizada o en
  // la bandeja). WhatsApp Web depende de un websocket con heartbeat constante para
  // mantener la sesión enlazada; si se limita el tiempo suficiente, el socket muere,
  // WhatsApp lo trata como una desconexión real y al volver hay que recargar todo — y,
  // si pasa demasiado tiempo así, cierra la sesión y pide escanear el QR de nuevo.
  // Los <webview> solo pueden cargar nuestro preload y deben quedar aislados: aunque el
  // código de la interfaz fallara, un webview nunca recibe Node ni abre ventanas libres.
  mainWindow.webContents.on('will-attach-webview', (_e, webPreferences) => {
    // Siempre y solo nuestro preload, sin importar lo que pida el atributo del <webview>.
    webPreferences.preload = join(__dirname, '../preload/webview.js')
    webPreferences.nodeIntegration = false
    webPreferences.nodeIntegrationInSubFrames = false
    webPreferences.contextIsolation = true
    webPreferences.webSecurity = true
    webPreferences.allowRunningInsecureContent = false
  })

  // La ventana de la interfaz nunca debe navegar a contenido remoto (heredaría el
  // preload con acceso al API de Socialite).
  mainWindow.webContents.on('will-navigate', (e, url) => {
    const dev = process.env['ELECTRON_RENDERER_URL']
    if (url.startsWith('file://') || (dev && url.startsWith(dev))) return
    e.preventDefault()
    const safe = safeHttpUrl(url)
    if (safe) sendOpenTab(safe)
  })

  mainWindow.webContents.on('did-attach-webview', (_e, webContents) => {
    webContents.setBackgroundThrottling(false)
    attachContextMenu(webContents, (url) => sendOpenTab(url))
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
    webContents.setWindowOpenHandler(({ url }) => {
      sendOpenTab(url)
      return { action: 'deny' }
    })
    // Los atajos de teclado normales de un navegador (Ctrl+T, Ctrl+W...) los interpreta
    // el renderer — pero un <webview> es un proceso de contenido aparte: si el foco está
    // dentro (escribiendo en WhatsApp, por ejemplo), esas teclas nunca le llegan al
    // `window` de nuestra propia página. Los interceptamos aquí, en el propio guest,
    // ANTES de que el sitio los reciba, y se los reenviamos al renderer para que decida
    // qué hacer (sabe si estás en una pestaña de navegador o en una red, y cuál).
    webContents.on('before-input-event', (event, input) => {
      const action = browserShortcutFromInput(input)
      if (!action) return
      event.preventDefault()
      mainWindow?.webContents.send('shortcut:action', action)
    })
    // No interceptamos la Notification API (ver preload/webview.ts), así que el clic en
    // una notificación lo maneja el propio sitio — casi todos llaman a algo como
    // `window.focus()` sobre su propia página al hacer clic. Cuando eso pasa en una red
    // que ahora mismo NO se está mostrando, lo tomamos como "quiere ver esto" — traemos
    // la ventana al frente y le pedimos al renderer que cambie a esa red (y de perfil,
    // si hace falta). Es lo más parecido a un "responder desde la notificación" que se
    // puede lograr sin automatizar el DOM de cada red.
    webContents.on('focus', () => {
      const meta = metaForSession(webContents.session)
      if (!meta || meta.instanceId === BROWSER_TAB_INSTANCE_ID) return
      handleGuestFocus(meta.profileId, meta.instanceId)
    })
  })

  // Mismo interceptor que arriba, para cuando el foco está en la propia app (la barra
  // lateral, un modal...) y no dentro de ningún <webview>.
  mainWindow.webContents.on('before-input-event', (event, input) => {
    const action = browserShortcutFromInput(input)
    if (!action) return
    event.preventDefault()
    mainWindow?.webContents.send('shortcut:action', action)
  })

  mainWindow.on('ready-to-show', () => mainWindow?.show())

  mainWindow.on('close', (e) => {
    const { closeToTray } = getSettings()
    if (!isQuitting && closeToTray) {
      e.preventDefault()
      mainWindow?.hide()
    }
  })

  const notifyMaximizedState = (): void => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('window:maximized-changed', mainWindow.isMaximized())
    }
  }
  mainWindow.on('maximize', notifyMaximizedState)
  mainWindow.on('unmaximize', notifyMaximizedState)

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    // Enlaces externos (p.ej. "abrir en el navegador", oauth de terceros que se sale del flujo) → navegador del sistema.
    const safe = safeHttpUrl(url, true)
    if (safe) void shell.openExternal(safe)
    return { action: 'deny' }
  })

  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

function registerIpc(): void {
  ipcMain.handle('app:get-state', () => store.store as AppState)

  ipcMain.handle('app:update-settings', (_e, rawPatch: Partial<AppState['settings']>) => {
    const patch = sanitizeSettingsPatch(rawPatch)
    store.set('settings', { ...getSettings(), ...patch })
    if (patch.startAtLogin !== undefined) applyLoginItemSettings()
    return store.store as AppState
  })

  ipcMain.handle('profile:add', (_e, data: { name: string; icon: string; color: string }) => {
    const profile: Profile = { id: nanoid(8), name: data.name || 'Nuevo perfil', icon: data.icon || 'User', color: data.color || '#6C5CE7', services: [] }
    store.set('profiles', [...store.get('profiles'), profile])
    return profile
  })

  ipcMain.handle('profile:update', (_e, id: string, patch: Partial<Profile>) => {
    const profiles = store.get('profiles').map((p) => (p.id === id ? { ...p, ...patch } : p))
    store.set('profiles', profiles)
  })

  ipcMain.handle('profile:delete', (_e, id: string) => {
    const doomed = store.get('profiles').find((p) => p.id === id)
    for (const inst of doomed?.services ?? []) purgeInstance(id, inst.instanceId)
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
    if (!entry) throw new Error('Servicio no encontrado en el catálogo')
    const profiles = store.get('profiles')
    const profile = profiles.find((p) => p.id === profileId)
    if (!profile) throw new Error('Perfil no encontrado')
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
    profile.services = profile.services.map((s) => (s.instanceId === instanceId ? { ...s, ...patch } : s))
    store.set('profiles', profiles.map((p) => (p.id === profileId ? profile : p)))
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

  ipcMain.handle('webview:register-partition', (_e, profileId: string, instanceId: string) => {
    configurePartition(partitionFor(profileId, instanceId), profileId, instanceId)
    return partitionFor(profileId, instanceId)
  })

  ipcMain.handle('webview:get-preload-path', () => {
    return pathToFileURL(join(__dirname, '../preload/webview.js')).toString()
  })

  // --- Vistas nativas (WebContentsView) para servicios que bloquean <webview> (Gmail, Outlook) ---
  ipcMain.handle('nativeview:create', (_e, profileId: string, instanceId: string, url: string) => {
    if (!mainWindow) return
    const partition = partitionFor(profileId, instanceId)
    configurePartition(partition, profileId, instanceId)
    nativeViews.createNativeView(mainWindow, profileId, instanceId, partition, url, app.userAgentFallback)
  })

  ipcMain.on('nativeview:set-bounds', (_e, instanceId: string, bounds: { x: number; y: number; width: number; height: number }) => {
    nativeViews.setNativeViewBounds(instanceId, bounds)
  })

  ipcMain.on('nativeview:set-visible', (_e, instanceId: string, visible: boolean) => {
    nativeViews.setNativeViewVisible(instanceId, visible)
  })

  ipcMain.on('nativeview:reload', (_e, instanceId: string) => {
    nativeViews.reloadNativeView(instanceId)
  })

  ipcMain.on('nativeview:destroy', (_e, instanceId: string) => {
    if (mainWindow) nativeViews.destroyNativeView(mainWindow, instanceId)
  })

  ipcMain.on('nativeview:unread-update', (_e, instanceId: string, count: number) => {
    badge.setUnread(instanceId, count, mainWindow)
    mainWindow?.webContents.send('nativeview:unread-changed', instanceId, count)
  })

  ipcMain.on('nativeview:open-link', (_e, url: string) => {
    sendOpenTab(url)
  })

  ipcMain.handle('dnd:is-active', () => isWithinDnd())

  ipcMain.on('unread:update', (_e, instanceId: string, count: number) => {
    badge.setUnread(instanceId, count, mainWindow)
  })

  ipcMain.handle('shell:open-external', (_e, url: string) => {
    const safe = safeHttpUrl(url, true)
    if (safe) return shell.openExternal(safe)
  })

  ipcMain.handle('window:is-maximized', () => mainWindow?.isMaximized() ?? false)
  ipcMain.on('window:minimize', () => mainWindow?.minimize())
  ipcMain.on('window:toggle-maximize', () => {
    if (!mainWindow) return
    mainWindow.isMaximized() ? mainWindow.unmaximize() : mainWindow.maximize()
  })
  ipcMain.on('window:close', () => mainWindow?.close())
  ipcMain.on('app:quit', () => { isQuitting = true; app.quit() })

  ipcMain.handle('app:export-config', async () => {
    if (!mainWindow) return null
    const { filePath, canceled } = await dialog.showSaveDialog(mainWindow, {
      title: 'Exportar configuración de Socialite',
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
      title: 'Importar configuración de Socialite',
      filters: [{ name: 'JSON', extensions: ['json'] }],
      properties: ['openFile']
    })
    if (canceled || filePaths.length === 0) return false
    const fs = await import('fs/promises')
    const raw = await fs.readFile(filePaths[0], 'utf-8')
    const parsed = JSON.parse(raw) as AppState
    if (!parsed.profiles || !parsed.settings) throw new Error('Archivo inválido')
    store.set('profiles', parsed.profiles)
    // Una copia de seguridad es un archivo ajeno: solo se aceptan ajustes válidos y el
    // navegador externo no se importa nunca (acaba ejecutándose).
    const { externalBrowserPath: _skip, ...importedSettings } = sanitizeSettingsPatch(parsed.settings) as AppState['settings']
    store.set('settings', { ...getSettings(), ...importedSettings })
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

  ipcMain.handle('catalog:get', () => CATALOG)

  // --- Sitios personalizados (redes/páginas que no están en el catálogo curado) ---
  ipcMain.handle('customService:add', async (_e, data: { name: string; url: string }) => {
    const name = data.name.trim()
    if (!name) throw new Error('Ponle un nombre al sitio')
    const rawUrl = data.url.trim()
    if (!rawUrl) throw new Error('Ponle una URL al sitio')
    const url = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`
    let domain: string
    try {
      domain = new URL(url).hostname
    } catch {
      throw new Error('Esa URL no parece válida')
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
      iconDataUrl: await fetchIconDataUrl(domain, url)
    }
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
      title: 'Cargar extensión descomprimida (formato Chrome)',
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
      title: 'Cargar extensión de Firefox (.xpi)',
      filters: [{ name: 'Extensión de Firefox', extensions: ['xpi', 'zip'] }],
      properties: ['openFile']
    })
    if (canceled || filePaths.length === 0) return null
    const entry = await extensions.addExtensionFromXpi(filePaths[0])
    await resyncAllExtensions()
    return entry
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
      title: 'Selecciona el ejecutable de tu navegador',
      properties: ['openFile']
    })
    if (canceled || filePaths.length === 0) return null
    pickedBrowserPath = filePaths[0]
    return filePaths[0]
  })

  ipcMain.on('service:login-external-browser', (_e, profileId: string, url: string) => {
    launchAppModeBrowser(profileId, url)
  })

  updater.registerUpdaterIpc(() => mainWindow, () => { isQuitting = true })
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

function pidFilePath(): string {
  return join(app.getPath('userData'), 'socialite.pid')
}

// requestSingleInstanceLock() por sí solo debería bastar, pero en la práctica llegaron
// a convivir dos procesos completos de Socialite (probablemente porque una
// reinstalación del paquete reemplazó el binario mientras la instancia anterior seguía
// viva, oculta en la bandeja, y el candado de Electron no lo detectó). Añadimos un
// segundo cerrojo, más tosco pero infalible: un archivo con el PID de quien tiene la
// app abierta ahora mismo. En Linux, además, comprobamos vía /proc que ese PID sigue
// siendo de verdad un proceso de Socialite y no otro programa cualquiera que haya
// reciclado ese número tras un reinicio.
function anotherInstanceIsAlive(): boolean {
  let pid: number
  try {
    pid = parseInt(readFileSync(pidFilePath(), 'utf-8').trim(), 10)
  } catch {
    return false // no hay archivo de PID todavía: es la primera vez que se abre
  }
  if (!pid || pid === process.pid) return false
  try {
    process.kill(pid, 0) // no mata nada (señal 0): lanza si ese PID ya no existe
  } catch {
    return false
  }
  if (process.platform === 'linux') {
    try {
      return readlinkSync(`/proc/${pid}/exe`).toLowerCase().includes('socialite')
    } catch {
      return false // no pudimos confirmar de quién es ese PID -> lo damos por muerto
    }
  }
  return true
}

function writeOwnPidFile(): void {
  try {
    writeFileSync(pidFilePath(), String(process.pid))
  } catch (err) {
    console.warn('[Socialite] no se pudo escribir el archivo de PID:', err)
  }
}

function removeOwnPidFile(): void {
  try {
    unlinkSync(pidFilePath())
  } catch {
    // nada que borrar
  }
}

// Solo una instancia a la vez: además de ser confuso tener varios iconos en la
// bandeja, dos procesos escribiendo a la vez sobre la misma sesión de Chromium en disco
// (mismo perfil de WhatsApp/Gmail/etc) puede corromperla y causar cierres de sesión
// o comportamientos erráticos sin motivo aparente.
const gotSingleInstanceLock = app.requestSingleInstanceLock() && !anotherInstanceIsAlive()

if (!gotSingleInstanceLock) {
  app.releaseSingleInstanceLock()
  app.quit()
} else {
  writeOwnPidFile()
  app.on('second-instance', () => showWindow('second-instance'))

  app.whenReady().then(() => {
    app.userAgentFallback = sanitizedUserAgent()
    ensureActiveProfile()
    applyLoginItemSettings()
    createWindow()
    createTray()
    registerIpc()
    registerGlobalShortcuts()
    void cacheMissingCustomIcons()
    updater.startAutoUpdateChecks()

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
      else showWindow('activate')
    })
  })

  app.on('before-quit', () => { isQuitting = true })

  app.on('will-quit', () => {
    globalShortcut.unregisterAll()
    removeOwnPidFile()
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
}
