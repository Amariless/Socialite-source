import { app, screen } from 'electron'
import type { BrowserWindow, Rectangle } from 'electron'
import { readFileSync, writeFileSync } from 'fs'
import { join } from 'path'

interface SavedState {
  bounds: Rectangle
  maximized: boolean
}

const MIN_WIDTH = 980
const MIN_HEIGHT = 620
const file = (): string => join(app.getPath('userData'), 'window-state.json')

// Recorta un tamaño y una posición para que la ventana quepa entera en la zona útil de la
// pantalla (sin barras del sistema). Sin esto, el tamaño guardado en un monitor grande se
// desborda en un portátil de 1366x768, y el de por defecto también.
export function fitBounds(b: Partial<Rectangle> & { width: number; height: number }, work: Rectangle): Rectangle {
  const width = Math.min(b.width, work.width)
  const height = Math.min(b.height, work.height)
  const x = b.x === undefined ? work.x + Math.round((work.width - width) / 2) : Math.min(Math.max(b.x, work.x), work.x + work.width - width)
  const y = b.y === undefined ? work.y + Math.round((work.height - height) / 2) : Math.min(Math.max(b.y, work.y), work.y + work.height - height)
  return { x, y, width, height }
}

// Tamaño de ventana que cabe en la pantalla principal, con una posición centrada.
export function sizedForScreen(width: number, height: number): Rectangle {
  return fitBounds({ width, height }, screen.getPrimaryDisplay().workArea)
}

function intersects(a: Rectangle, b: Rectangle): boolean {
  const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)
  const h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y)
  return w >= 120 && h >= 60
}

// Tamaño y posición de la última sesión. Solo vale si el archivo es coherente y la ventana
// cae (al menos en parte) dentro de alguna pantalla conectada ahora mismo — un monitor
// desconectado no debe dejar la ventana fuera de la vista.
export function loadWindowState(): SavedState | null {
  try {
    const raw = JSON.parse(readFileSync(file(), 'utf-8')) as Partial<SavedState>
    const b = raw.bounds
    if (!b || ![b.x, b.y, b.width, b.height].every((n) => typeof n === 'number' && Number.isFinite(n))) return null
    if (b.width < MIN_WIDTH || b.height < MIN_HEIGHT) return null
    if (!screen.getAllDisplays().some((d) => intersects(b, d.workArea))) return null
    return { bounds: fitBounds(b, screen.getDisplayMatching(b).workArea), maximized: raw.maximized === true }
  } catch {
    return null
  }
}

export function trackWindowState(win: BrowserWindow): void {
  let timer: NodeJS.Timeout | null = null
  const save = (): void => {
    if (win.isDestroyed() || win.isMinimized() || win.isFullScreen()) return
    try {
      // getNormalBounds da el tamaño "restaurado" aunque la ventana esté maximizada.
      const state: SavedState = { bounds: win.getNormalBounds(), maximized: win.isMaximized() }
      writeFileSync(file(), JSON.stringify(state))
    } catch {
      /* no pasa nada si no se puede guardar */
    }
  }
  const later = (): void => {
    if (timer) clearTimeout(timer)
    timer = setTimeout(save, 600)
  }
  win.on('resize', later)
  win.on('move', later)
  win.on('maximize', save)
  win.on('unmaximize', save)
  win.on('close', save)
}
