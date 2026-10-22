import { app } from 'electron'
import type { WebContents } from 'electron'
import type { DarkMode } from '../shared/types'

// Modo oscuro por red (y para las pestañas de navegador):
//  - 'auto'  → le decimos a la página que el sistema prefiere oscuro (prefers-color-scheme:
//              dark). Las webs que tienen tema oscuro (WhatsApp, Discord, YouTube…) lo
//              activan solas y se ven perfectas.
//  - 'force' → para webs sin tema oscuro: se invierten los colores de la página
//              (imágenes y vídeos se re-invierten para que se vean normales).
// Es solo visual: no toca el contenido ni las cuentas.

const FORCE_CSS = `
html { filter: invert(1) hue-rotate(180deg) !important; background: #fff !important; }
img, picture, video, canvas, svg image, iframe, [style*="background-image"] {
  filter: invert(1) hue-rotate(180deg) !important;
}
`

interface Tracked {
  wc: WebContents
  cssKey?: string
  emulating: boolean
  // Cola: dos aplicaciones seguidas (dom-ready + cambio de ajuste) no deben solaparse,
  // o se insertaría el CSS dos veces y una copia quedaría sin poder quitarse.
  queue: Promise<void>
}

const tracked = new Map<number, Tracked>()
let resolveMode: (wc: WebContents) => DarkMode = () => 'off'

async function setEmulation(t: Tracked, dark: boolean): Promise<void> {
  const { wc } = t
  if (wc.isDestroyed()) return
  try {
    if (!wc.debugger.isAttached()) {
      if (!dark) return
      wc.debugger.attach('1.3')
    }
    await wc.debugger.sendCommand('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-color-scheme', value: dark ? 'dark' : '' }]
    })
    t.emulating = dark
    if (!dark && wc.debugger.isAttached()) wc.debugger.detach()
  } catch {
    /* otro cliente del depurador (DevTools) lo tiene: se intentará en la próxima carga */
  }
}

function apply(t: Tracked): Promise<void> {
  t.queue = t.queue.then(() => applyNow(t)).catch(() => undefined)
  return t.queue
}

async function applyNow(t: Tracked): Promise<void> {
  const { wc } = t
  if (wc.isDestroyed()) return
  const mode = resolveMode(wc)

  if (mode === 'force') {
    if (t.emulating) await setEmulation(t, false)
    if (!t.cssKey) {
      try {
        t.cssKey = await wc.insertCSS(FORCE_CSS)
      } catch {
        /* la página aún no está lista: dom-ready volverá a intentarlo */
      }
    }
    return
  }

  if (t.cssKey) {
    try {
      await wc.removeInsertedCSS(t.cssKey)
    } catch {
      /* el documento ya cambió */
    }
    t.cssKey = undefined
  }
  if (mode === 'auto') await setEmulation(t, true)
  else if (t.emulating) await setEmulation(t, false)
}

export function initDarkMode(resolver: (wc: WebContents) => DarkMode): void {
  resolveMode = resolver
  app.on('web-contents-created', (_e, wc) => {
    // Solo contenido de redes y pestañas (webview y WebContentsView), nunca la propia
    // interfaz de Socialite.
    const type = wc.getType()
    if (type !== 'webview' && type !== 'browserView') return
    const t: Tracked = { wc, emulating: false, queue: Promise.resolve() }
    tracked.set(wc.id, t)
    wc.on('dom-ready', () => {
      // Documento nuevo: el CSS insertado antes ya no existe.
      t.cssKey = undefined
      void apply(t)
    })
    wc.once('destroyed', () => tracked.delete(wc.id))
  })
}

let timer: NodeJS.Timeout | null = null

// Reaplica a todo lo abierto cuando cambia el ajuste de alguna red o del navegador.
export function reapplyAllDarkModes(): void {
  if (timer) return
  timer = setTimeout(() => {
    timer = null
    for (const t of tracked.values()) void apply(t)
  }, 60)
}
