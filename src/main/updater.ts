import { app, ipcMain } from 'electron'
import type { BrowserWindow } from 'electron'
import { autoUpdater } from 'electron-updater'
import type { UpdateStatus } from '../shared/types'
import { is } from './is'

// Actualizaciones desde el repositorio público de lanzamientos en GitHub (ver "publish"
// en package.json). electron-updater compara la versión de esta build con la del último
// release publicado: si la de GitHub es mayor, ofrece descargarla e instalarla. Ya no
// depende de ninguna carpeta local.

let status: UpdateStatus = { state: 'idle' }
let getWindow: () => BrowserWindow | null = () => null
let markQuitting: () => void = () => undefined
let checkTimer: NodeJS.Timeout | null = null

const SIX_HOURS = 6 * 60 * 60 * 1000

function setStatus(next: UpdateStatus): void {
  status = next
  const win = getWindow()
  if (win && !win.isDestroyed()) win.webContents.send('update:status', status)
}

// En desarrollo (npm run dev) no hay build empaquetada ni app-update.yml, así que no se
// puede actualizar nada.
function canUpdate(): boolean {
  return app.isPackaged && !is.dev
}

let configured = false
function configure(): void {
  if (configured) return
  configured = true
  autoUpdater.autoDownload = false
  autoUpdater.autoInstallOnAppQuit = false
  autoUpdater.allowPrerelease = false

  autoUpdater.on('checking-for-update', () => setStatus({ state: 'checking' }))
  autoUpdater.on('update-not-available', () => setStatus({ state: 'none' }))
  autoUpdater.on('update-available', (info) =>
    setStatus({
      state: 'available',
      version: info.version,
      notes: typeof info.releaseNotes === 'string' ? info.releaseNotes : undefined
    })
  )
  autoUpdater.on('download-progress', (p) => {
    const version = status.state === 'downloading' || status.state === 'available' ? status.version : ''
    setStatus({ state: 'downloading', version, percent: Math.round(p.percent) })
  })
  autoUpdater.on('update-downloaded', (info) => setStatus({ state: 'downloaded', version: info.version }))
  autoUpdater.on('error', (err) => setStatus({ state: 'error', message: err?.message ?? 'Error desconocido al actualizar' }))
}

async function check(): Promise<void> {
  if (!canUpdate()) {
    setStatus({ state: 'unsupported', reason: 'Las actualizaciones solo funcionan en la app instalada, no en modo desarrollo.' })
    return
  }
  configure()
  try {
    await autoUpdater.checkForUpdates()
  } catch (err) {
    setStatus({ state: 'error', message: (err as Error).message })
  }
}

export function startAutoUpdateChecks(): void {
  if (!canUpdate()) return
  // Un poco después de arrancar (para no competir con la carga de las redes) y luego
  // cada 6 horas mientras la app siga abierta.
  setTimeout(() => void check(), 20_000)
  checkTimer = setInterval(() => void check(), SIX_HOURS)
  checkTimer.unref()
}

export function registerUpdaterIpc(windowGetter: () => BrowserWindow | null, onQuitRequested: () => void): void {
  getWindow = windowGetter
  markQuitting = onQuitRequested

  ipcMain.handle('app:get-version', () => app.getVersion())
  ipcMain.handle('update:get-status', () => status)
  ipcMain.handle('update:check', () => check())

  ipcMain.handle('update:download', async () => {
    if (!canUpdate() || status.state !== 'available') return
    const version = status.version
    setStatus({ state: 'downloading', version, percent: 0 })
    try {
      await autoUpdater.downloadUpdate()
    } catch (err) {
      setStatus({ state: 'error', message: (err as Error).message })
    }
  })

  ipcMain.handle('update:install', () => {
    if (status.state !== 'downloaded') return
    // Que el cierre de la ventana no se quede en la bandeja: hay que salir de verdad
    // para que el instalador pueda reemplazar los archivos.
    markQuitting()
    autoUpdater.quitAndInstall(false, true)
  })
}
