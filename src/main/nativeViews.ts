import { BrowserWindow, WebContentsView } from 'electron'
import { join } from 'path'
import { attachContextMenu } from './contextMenu'
import { trackCustomCss } from './customCss'

// Vistas embebidas "de verdad" (WebContentsView, el reemplazo moderno de <webview> que
// recomienda el propio Electron) para servicios que bloquean el inicio de sesión dentro
// de un <webview> — hoy en día, Gmail y Outlook. Se comportan igual que cualquier otra
// red para el usuario (misma sesión por perfil+servicio, mismos permisos, mismo
// bloqueo de rastreadores), solo cambia el mecanismo de embebido.

interface Entry {
  view: WebContentsView
  instanceId: string
  profileId: string
  lastBounds: { x: number; y: number; width: number; height: number }
  visible: boolean
}

const ZERO_BOUNDS = { x: 0, y: 0, width: 0, height: 0 }

const views = new Map<string, Entry>()

function preloadPath(): string {
  return join(__dirname, '../preload/nativeview.js')
}

export function createNativeView(win: BrowserWindow, profileId: string, instanceId: string, partition: string, url: string, userAgent: string): boolean {
  if (views.has(instanceId)) return false

  const view = new WebContentsView({
    webPreferences: {
      partition,
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false,
      preload: preloadPath(),
      additionalArguments: [`--socialite-instance=${instanceId}`]
    }
  })
  // Importante: además de setVisible(false), la ponemos a tamaño cero. Ocultar una
  // WebContentsView detiene el dibujo, pero en algunas versiones de Electron NO retira
  // la vista del "hit testing" del ratón — se queda invisible pero sigue capturando
  // los clics de lo que sea que esté debajo (webviews de otras redes, en nuestro caso),
  // dejando la app entera sin poder interactuar con nada más). Ponerla a 0x0 lo evita
  // por completo, pase lo que pase con setVisible.
  view.setBounds(ZERO_BOUNDS)
  view.setVisible(false)
  // Igual que con los <webview>: sin esto, Chromium frena los timers en cuanto la vista
  // queda oculta (que es su estado normal salvo cuando el usuario la tiene abierta),
  // lo que puede desconectar sesiones que dependen de una conexión persistente.
  view.webContents.setBackgroundThrottling(false)
  view.webContents.setUserAgent(userAgent)
  view.webContents.setWindowOpenHandler(({ url: targetUrl }) => {
    view.webContents.loadURL(targetUrl)
    return { action: 'deny' }
  })
  attachContextMenu(view.webContents, (targetUrl) => {
    if (/^https?:\/\//i.test(targetUrl)) win.webContents.send('browser:open-tab', targetUrl, false, profileId)
  })
  // Ver el porqué en main/index.ts (mismo mecanismo para los <webview>): un clic en una
  // notificación de Gmail/Outlook hace que su página llame a algo como window.focus(),
  // que es la señal más cercana disponible a "quiero ver esto" sin automatizar el sitio.
  view.webContents.on('focus', () => guestFocusHandler?.(profileId, instanceId))
  trackCustomCss(view.webContents, instanceId)

  // Si el proceso de la vista se cae, se recarga sola (hasta 3 veces seguidas).
  let crashes = 0
  view.webContents.on('render-process-gone', (_e, details) => {
    if (details.reason === 'clean-exit' || crashes >= 3 || view.webContents.isDestroyed()) return
    crashes += 1
    setTimeout(() => {
      if (!view.webContents.isDestroyed()) view.webContents.reload()
    }, 1500)
  })

  win.contentView.addChildView(view)
  view.webContents.loadURL(url)

  views.set(instanceId, { view, instanceId, profileId, lastBounds: ZERO_BOUNDS, visible: false })

  win.once('closed', () => {
    views.delete(instanceId)
  })
  return true
}

export function setNativeViewBounds(instanceId: string, bounds: { x: number; y: number; width: number; height: number }): void {
  const entry = views.get(instanceId)
  if (!entry) return
  entry.lastBounds = bounds
  if (entry.visible) entry.view.setBounds(bounds)
}

export function setNativeViewVisible(instanceId: string, visible: boolean): void {
  const entry = views.get(instanceId)
  if (!entry) return
  entry.visible = visible
  if (visible) {
    entry.view.setBounds(entry.lastBounds)
    entry.view.setVisible(true)
  } else {
    entry.view.setVisible(false)
    entry.view.setBounds(ZERO_BOUNDS)
  }
}

let lastNativeNav = 0

export function navigateNativeView(instanceId: string, dir: 'back' | 'forward'): void {
  // Misma protección que en la interfaz: ignora una orden casi simultánea duplicada.
  const now = Date.now()
  if (now - lastNativeNav < 300) return
  lastNativeNav = now
  const history = views.get(instanceId)?.view.webContents.navigationHistory
  if (!history) return
  if (dir === 'back' && history.canGoBack()) history.goBack()
  if (dir === 'forward' && history.canGoForward()) history.goForward()
}

export function reloadNativeView(instanceId: string): void {
  views.get(instanceId)?.view.webContents.reload()
}

export function resetNativeView(instanceId: string, url: string): void {
  views.get(instanceId)?.view.webContents.loadURL(url)
}

// Quién decide qué hacer cuando una vista pide el foco (ver handleGuestFocus en index.ts).
let guestFocusHandler: ((profileId: string, instanceId: string) => void) | null = null
export function setGuestFocusHandler(fn: (profileId: string, instanceId: string) => void): void {
  guestFocusHandler = fn
}

export function destroyNativeView(win: BrowserWindow, instanceId: string): void {
  const entry = views.get(instanceId)
  if (!entry) return
  win.contentView.removeChildView(entry.view)
  views.delete(instanceId)
  // Quitarla de la ventana no mata su proceso: hay que cerrar el WebContents, si no
  // sigue consumiendo memoria (y reproduciendo audio) hasta que el GC se acuerde.
  if (!entry.view.webContents.isDestroyed()) entry.view.webContents.close()
}

export function destroyAllNativeViews(win: BrowserWindow): void {
  for (const instanceId of [...views.keys()]) destroyNativeView(win, instanceId)
}

export function nativeViewContents(instanceId: string): Electron.WebContents | null {
  return views.get(instanceId)?.view.webContents ?? null
}

// Las vistas nativas vivas, para medir lo que gastan.
export function listNativeViews(): { instanceId: string; profileId: string; wc: Electron.WebContents }[] {
  return [...views.values()].map((e) => ({ instanceId: e.instanceId, profileId: e.profileId, wc: e.view.webContents }))
}

export function hasNativeView(instanceId: string): boolean {
  return views.has(instanceId)
}
