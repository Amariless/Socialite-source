import { app, BrowserWindow, nativeImage } from 'electron'
import { tr } from './i18n'

// Mantiene el conteo de no leídos por instancia de servicio y actualiza
// el badge del dock (macOS/Linux) o el overlay del icono en la barra de tareas (Windows).
// En Linux viaja por D-Bus (LauncherEntry: KDE, Dash to Dock…) y se asocia al .desktop, que
// por eso se declara en "desktopName" del package.json.
const counts = new Map<string, number>()

function totalCount(): number {
  let sum = 0
  for (const v of counts.values()) sum += v
  return sum
}

function drawOverlay(count: number): Electron.NativeImage {
  const size = 64
  const canvas = `
    <svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">
      <circle cx="32" cy="32" r="30" fill="#FF3B30" stroke="white" stroke-width="3"/>
      <text x="32" y="41" font-size="${count > 99 ? 22 : 30}" font-family="Arial, sans-serif" font-weight="700" fill="white" text-anchor="middle">${count > 99 ? '99+' : count}</text>
    </svg>`
  return nativeImage.createFromDataURL(`data:image/svg+xml;base64,${Buffer.from(canvas).toString('base64')}`)
}

export function setUnread(instanceId: string, count: number, win: BrowserWindow | null): void {
  if ((counts.get(instanceId) ?? 0) === count) return
  if (count > 0) counts.set(instanceId, count)
  else counts.delete(instanceId)
  const total = totalCount()

  if (process.platform === 'darwin' || process.platform === 'linux') {
    app.setBadgeCount(total)
  }
  if (process.platform === 'win32' && win && !win.isDestroyed()) {
    if (total > 0) {
      win.setOverlayIcon(drawOverlay(total), tr('badge.unread', { n: total }))
    } else {
      win.setOverlayIcon(null, '')
    }
  }
}

export function removeInstance(instanceId: string): void {
  counts.delete(instanceId)
}
