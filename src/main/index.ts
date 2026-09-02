import { app, BrowserWindow, Tray, Menu, ipcMain, session, shell, dialog, nativeImage, globalShortcut, nativeTheme } from 'electron'
import type { Session } from 'electron'
import { join } from 'path'
import { pathToFileURL } from 'url'
import { is } from './is'
import store, { ensureActiveProfile } from './store'
import { isTrackerUrl } from './trackerBlocklist'
import { CATALOG, getCatalogEntry } from '../shared/catalog'
import type { AppState, Profile, ServiceInstance, DetectedExtension } from '../shared/types'
import { nanoid } from 'nanoid'
import * as badge from './badge'
import * as extensions from './extensions'
import * as nativeViews from './nativeViews'

let mainWindow: BrowserWindow | null = null
let tray: Tray | null = null
let isQuitting = false
const partitionSessions = new Map<string, Session>()

function broadcastState(): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('state:changed', store.store as AppState)
  }
}

store.onDidAnyChange(() => broadcastState())

function partitionFor(profileId: string, instanceId: string): string {
  return `persist:${profileId}__${instanceId}`
}

// Concedido/denegado en vivo, según el interruptor de la red, el maestro global y "No
// molestar" — igual que si un usuario real hubiera concedido o denegado el permiso de
// notificaciones para ese sitio en Chrome. A diferencia de sustituir la Notification
// API en la página, esto es indistinguible de un navegador genuino.
function isNotificationAllowedForInstance(instanceId: string): boolean {
  const settings = store.get('settings')
  if (!settings.globalNotifications) return false
  if (isWithinDnd()) return false
  for (const profile of store.get('profiles')) {
    const instance = profile.services.find((s) => s.instanceId === instanceId)
    if (instance) return instance.notificationsEnabled
  }
  return true
}

const ALWAYS_ALLOWED_PERMISSIONS = ['media', 'clipboard-sanitized-write', 'fullscreen', 'pointerLock']

// Configura filtrado de rastreadores + permisos + extensiones por partición, una sola vez por partición.
function configurePartition(partition: string, instanceId: string): void {
  if (partitionSessions.has(partition)) return
  const ses = session.fromPartition(partition)
  partitionSessions.set(partition, ses)

  ses.webRequest.onBeforeRequest({ urls: ['*://*/*'] }, (details, callback) => {
    const blockTrackers = store.get('settings').blockTrackers
    if (blockTrackers && isTrackerUrl(details.url)) {
      callback({ cancel: true })
    } else {
      callback({ cancel: false })
    }
  })

  ses.setPermissionRequestHandler((_webContents, permission, callback) => {
    if (permission === 'notifications') {
      callback(isNotificationAllowedForInstance(instanceId))
      return
    }
    callback(ALWAYS_ALLOWED_PERMISSIONS.includes(permission))
  })

  ses.setPermissionCheckHandler((_webContents, permission) => {
    if (permission === 'notifications') return isNotificationAllowedForInstance(instanceId)
    return ALWAYS_ALLOWED_PERMISSIONS.includes(permission)
  })

  ses.setDisplayMediaRequestHandler?.((_request, callback) => {
    // Permite compartir pantalla en apps de videollamada (Teams/Meet/Discord) sin prompts rotos.
    callback({})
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
  const { dnd } = store.get('settings')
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
  const { startAtLogin } = store.get('settings')
  if (process.platform === 'linux') return // manejar autostart en Linux vía .desktop queda fuera del MVP
  app.setLoginItemSettings({ openAtLogin: startAtLogin, openAsHidden: true })
}

function createTray(): void {
  const icon = nativeImage.createFromPath(join(__dirname, '../../build/icon-256.png')).resize({ width: 32, height: 32 })
  tray = new Tray(icon)
  tray.setToolTip('Socialite')
  const menu = Menu.buildFromTemplate([
    { label: 'Abrir Socialite', click: () => showWindow() },
    { type: 'separator' },
    {
      label: 'No molestar',
      type: 'checkbox',
      checked: store.get('settings').dnd.enabled,
      click: (item) => {
        store.set('settings.dnd.enabled', item.checked)
      }
    },
    { type: 'separator' },
    { label: 'Salir', click: () => { isQuitting = true; app.quit() } }
  ])
  tray.setContextMenu(menu)
  tray.on('click', () => showWindow())
}

function showWindow(): void {
  if (!mainWindow) return
  if (mainWindow.isMinimized()) mainWindow.restore()
  mainWindow.show()
  mainWindow.focus()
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
    icon: join(__dirname, '../../build/icon-256.png'),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      webviewTag: true,
      spellcheck: store.get('settings').spellcheck
    }
  })

  Menu.setApplicationMenu(null)

  mainWindow.on('ready-to-show', () => mainWindow?.show())

  mainWindow.on('close', (e) => {
    const { closeToTray } = store.get('settings')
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
    shell.openExternal(url)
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

  ipcMain.handle('app:update-settings', (_e, patch: Partial<AppState['settings']>) => {
    store.set('settings', { ...store.get('settings'), ...patch })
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
    badge.removeInstance(instanceId)
    badge.setUnread(instanceId, 0, mainWindow)
    const partition = partitionFor(profileId, instanceId)
    partitionSessions.delete(partition)
    extensions.forgetSession(partition)
    if (mainWindow && nativeViews.hasNativeView(instanceId)) nativeViews.destroyNativeView(mainWindow, instanceId)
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
    profile.services = orderedInstanceIds.map((id, i) => ({ ...(byId.get(id) as ServiceInstance), order: i })).filter(Boolean)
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
    configurePartition(partitionFor(profileId, instanceId), instanceId)
    return partitionFor(profileId, instanceId)
  })

  ipcMain.handle('webview:get-preload-path', () => {
    return pathToFileURL(join(__dirname, '../preload/webview.js')).toString()
  })

  // --- Vistas nativas (WebContentsView) para servicios que bloquean <webview> (Gmail, Outlook) ---
  ipcMain.handle('nativeview:create', (_e, profileId: string, instanceId: string, url: string) => {
    if (!mainWindow) return
    const partition = partitionFor(profileId, instanceId)
    configurePartition(partition, instanceId)
    nativeViews.createNativeView(mainWindow, instanceId, partition, url, app.userAgentFallback)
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

  ipcMain.handle('dnd:is-active', () => isWithinDnd())

  ipcMain.on('unread:update', (_e, instanceId: string, count: number) => {
    badge.setUnread(instanceId, count, mainWindow)
  })

  ipcMain.handle('shell:open-external', (_e, url: string) => shell.openExternal(url))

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
    store.set('settings', { ...store.get('settings'), ...parsed.settings })
    ensureActiveProfile()
    return true
  })

  ipcMain.handle('catalog:get', () => CATALOG)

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
}

function registerGlobalShortcuts(): void {
  globalShortcut.register('CommandOrControl+Shift+Space', () => {
    if (!mainWindow) return
    if (mainWindow.isVisible() && mainWindow.isFocused()) {
      mainWindow.hide()
    } else {
      showWindow()
    }
  })
}

app.whenReady().then(() => {
  app.userAgentFallback = sanitizedUserAgent()
  ensureActiveProfile()
  applyLoginItemSettings()
  createWindow()
  createTray()
  registerIpc()
  registerGlobalShortcuts()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
    else showWindow()
  })
})

app.on('before-quit', () => { isQuitting = true })

app.on('will-quit', () => {
  globalShortcut.unregisterAll()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
