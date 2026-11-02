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
    return { bounds: b, maximized: raw.maximized === true }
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
