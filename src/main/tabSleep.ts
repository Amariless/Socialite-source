import { app, ipcMain, webContents, type BrowserWindow, type NavigationEntry, type WebContents } from 'electron'
import { WAKE_SRC } from '../shared/browser'

// Historial de las pestañas dormidas: sus direcciones, la posición y el estado de cada
// página (dónde ibas, lo escrito en formularios), para devolvérselo al despertar. Solo vive
// en memoria, así que lo de una pestaña privada tampoco llega al disco.
type History = { entries: NavigationEntry[]; index: number }
const slept = new Map<string, History>()

// Electron solo deja restaurar el historial en una página que todavía no cargó nada. Por
// eso la pestaña que despierta nace con la marca WAKE_SRC: se le quita la dirección antes de
// crearse y se le devuelve el historial en cuanto se adjunta.
export function hookTabWake(host: WebContents): void {
  const waking = new WeakMap<WebContents, History>()
  host.on('will-attach-webview', (_e, _prefs, params) => {
    const src = params.src ?? ''
    if (!src.startsWith(WAKE_SRC)) return
    const id = src.slice(WAKE_SRC.length)
    const saved = slept.get(id)
    // Sin historial guardado carga la marca, y la interfaz navega a la dirección que tenía.
    if (!saved) return
    slept.delete(id)
    params.src = ''
    // Electron crea el guest en esta misma llamada: el siguiente contenido que nace es él.
    app.once('web-contents-created', (_created, guest) => waking.set(guest, saved))
  })
  host.on('did-attach-webview', (_e, guest) => {
    const saved = waking.get(guest)
    // Un fallo de carga se enseña en la propia pestaña (did-fail-load).
    if (saved) void guest.navigationHistory.restore(saved).catch(() => undefined)
  })
}

export function registerTabSleepIpc(windowGetter: () => BrowserWindow | null): void {
  // Solo páginas incrustadas en nuestra ventana.
  const guest = (id: number): WebContents | null => {
    const wc = webContents.fromId(id)
    return wc && !wc.isDestroyed() && wc.hostWebContents === windowGetter()?.webContents ? wc : null
  }

  ipcMain.handle('tab:remember', (_e, tabId: string, id: number) => {
    const history = guest(id)?.navigationHistory
    const entries = history?.getAllEntries()
    if (!history || !entries?.length) return false
    slept.set(tabId, { entries, index: history.getActiveIndex() })
    return true
  })

  ipcMain.on('tab:forget', (_e, tabId: string) => void slept.delete(tabId))
}
