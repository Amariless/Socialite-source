import { app, ipcMain } from 'electron'
import type { BrowserWindow } from 'electron'
import { AppImageUpdater, DebUpdater, PacmanUpdater, autoUpdater, type AppUpdater, type BaseUpdater } from 'electron-updater'
import type { UpdateStatus } from '../shared/types'
import { is } from './is'
import { tr } from './i18n'
import { logError } from './log'
import { HIDDEN_ARG } from './autostart'
import { hasActiveDownloads } from './downloads'
import { anotherInstanceIsAlive } from './singleInstance'
import { PASSWORD_DISMISSED, detectInstallKind, installWithPacman, type InstallKind } from './linuxPackage'

// Actualizaciones desde el repositorio público de lanzamientos en GitHub (ver "publish"
// en package.json). electron-updater compara la versión de esta build con la del último
// release publicado: si la de GitHub es mayor, ofrece descargarla e instalarla. Se usa
// desde la interfaz (aviso al abrir y Ajustes) y desde la terminal (socialite --update).

let status: UpdateStatus = { state: 'idle' }
let getWindow: () => BrowserWindow | null = () => null
let markQuitting: () => void = () => undefined
let checkTimer: NodeJS.Timeout | null = null
let downloadedFile: string | null = null
let applying = false

const SIX_HOURS = 6 * 60 * 60 * 1000

function setStatus(next: UpdateStatus): void {
  status = next
  const win = getWindow()
  if (win && !win.isDestroyed()) win.webContents.send('update:status', status)
}

let kind: InstallKind | null = null
function installKind(): InstallKind {
  kind ??= detectInstallKind(process.platform, process.env, process.execPath, process.resourcesPath)
  return kind
}

// En desarrollo (npm run dev) no hay build empaquetada ni app-update.yml, y una copia
// suelta (ni paquete ni AppImage) no tiene con qué reemplazarse.
function unsupportedReason(): string | null {
  if (!app.isPackaged || is.dev) return tr('update.devMode')
  if (installKind() === 'unknown') return tr('update.unsupported')
  return null
}

function needsPassword(): boolean {
  return installKind() === 'pacman' || installKind() === 'deb'
}

// Los errores de red traen cabeceras y trazas: para enseñarlos basta la primera línea.
function shortError(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err ?? '')
  return message.split('\n')[0].slice(0, 200) || tr('update.unknownError')
}

function fail(err: unknown): void {
  logError('update', err)
  setStatus({ state: 'error', message: shortError(err) })
}

let client: AppUpdater | null = null
function updater(): AppUpdater {
  if (client) return client
  const type = installKind()
  client = type === 'pacman' ? new PacmanUpdater() : type === 'appimage' ? new AppImageUpdater() : type === 'deb' ? new DebUpdater() : autoUpdater
  client.autoDownload = false
  client.autoInstallOnAppQuit = false
  client.allowPrerelease = false

  // Si ya se sabe que hay una versión nueva, volver a mirar no retira el aviso.
  client.on('checking-for-update', () => {
    if (status.state !== 'available') setStatus({ state: 'checking' })
  })
  client.on('update-not-available', () => setStatus({ state: 'none' }))
  client.on('update-available', (info) => setStatus({ state: 'available', version: info.version, needsPassword: needsPassword() }))
  client.on('download-progress', (p) => {
    if (status.state === 'downloading') setStatus({ ...status, percent: Math.round(p.percent) })
  })
  client.on('update-downloaded', (info) => {
    downloadedFile = info.downloadedFile
    setStatus({ state: 'downloaded', version: info.version })
  })
  client.on('error', fail)
  return client
}

async function check(): Promise<void> {
  const reason = unsupportedReason()
  if (reason) {
    setStatus({ state: 'unsupported', reason })
    return
  }
  // Con una versión a medio bajar o lista para instalar no se vuelve a empezar.
  if (status.state === 'downloading' || status.state === 'downloaded' || status.state === 'installing') return
  try {
    await updater().checkForUpdates()
  } catch (err) {
    fail(err)
  }
}

async function download(): Promise<void> {
  if (status.state !== 'available') return
  setStatus({ state: 'downloading', version: status.version, percent: 0 })
  try {
    await updater().downloadUpdate()
  } catch (err) {
    fail(err)
  }
}

async function install(): Promise<void> {
  if (status.state !== 'downloaded') return
  const { version } = status
  if (installKind() !== 'pacman') {
    // Que el cierre de la ventana no se quede en la bandeja: hay que salir de verdad
    // para que el instalador pueda reemplazar los archivos.
    markQuitting()
    updater().quitAndInstall(false, true)
    return
  }
  if (!downloadedFile) return
  setStatus({ state: 'installing', version })
  const result = await installWithPacman(downloadedFile, false)
  if (result.code !== 0) {
    if (result.code !== PASSWORD_DISMISSED) logError('update', result.detail)
    const problem = result.code === PASSWORD_DISMISSED ? tr('update.cancelled') : tr('update.installFailed', { detail: result.detail })
    setStatus({ state: 'downloaded', version, problem })
    return
  }
  markQuitting()
  app.relaunch({ execPath: process.execPath, args: process.argv.slice(1).filter((a) => a !== HIDDEN_ARG) })
  app.quit()
}

// El botón del aviso: buscar si hace falta, descargar, instalar y reiniciar, de una vez.
async function apply(): Promise<void> {
  if (applying) return
  applying = true
  try {
    if (status.state !== 'available' && status.state !== 'downloaded') await check()
    await download()
    const ready = status as UpdateStatus
    if (ready.state !== 'downloaded') return
    if (hasActiveDownloads()) setStatus({ ...ready, problem: tr('update.waitDownloads') })
    else await install()
  } finally {
    applying = false
  }
}

export function startAutoUpdateChecks(): void {
  if (unsupportedReason()) return
  // Poco después de arrancar (para no competir con la carga de las redes) y luego cada
  // 6 horas mientras la app siga abierta.
  setTimeout(() => void check(), 6000)
  checkTimer = setInterval(() => void check(), SIX_HOURS)
  checkTimer.unref()
}

export function registerUpdaterIpc(windowGetter: () => BrowserWindow | null, onQuitRequested: () => void): void {
  getWindow = windowGetter
  markQuitting = onQuitRequested

  ipcMain.handle('app:get-version', () => app.getVersion())
  ipcMain.handle('update:get-status', () => status)
  ipcMain.handle('update:check', () => check())
  ipcMain.handle('update:download', () => download())
  ipcMain.handle('update:install', () => install())
  ipcMain.handle('update:apply', () => apply())
}

// socialite --update: lo mismo sin abrir la ventana. Devuelve el código de salida.
export async function runUpdateCommand(): Promise<number> {
  const say = (text: string): void => void process.stdout.write(`${text}\n`)
  const failed = (): number => {
    say(status.state === 'error' ? tr('update.failed', { message: status.message }) : tr('update.unknownError'))
    return 1
  }
  const reason = unsupportedReason()
  if (reason) {
    say(reason)
    return 1
  }
  updater().logger = null
  say(tr('update.checking'))
  await check()
  const found = status as UpdateStatus
  if (found.state === 'none') {
    say(tr('update.upToDate', { version: app.getVersion() }))
    return 0
  }
  if (found.state !== 'available') return failed()
  say(tr('update.available', { version: found.version }))
  if (process.stdout.isTTY) {
    updater().on('download-progress', (p) => process.stdout.write(`\r${tr('update.downloading', { version: found.version, percent: Math.round(p.percent) })}`))
  }
  await download()
  if ((status as UpdateStatus).state !== 'downloaded') return failed()
  say(`${process.stdout.isTTY ? '\n' : ''}${tr('update.installing', { version: found.version })}`)
  if (installKind() === 'pacman') {
    const result = await installWithPacman(downloadedFile!, !!process.stdin.isTTY)
    if (result.code !== 0) {
      say(result.code === PASSWORD_DISMISSED && !process.stdin.isTTY ? tr('update.cancelled') : tr('update.installFailed', { detail: result.detail }))
      return 1
    }
  } else if (!(updater() as BaseUpdater).install(false, false)) {
    return failed()
  }
  say(tr('update.done', { version: found.version }))
  if (anotherInstanceIsAlive()) say(tr('update.stillOpen'))
  return 0
}
