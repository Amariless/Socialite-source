import type { WebContents } from 'electron'

// Estilos propios de una red (Ajustes de la red → «Estilo personalizado»): se añaden a su
// página en cada carga y se actualizan al instante cuando se editan.
interface Tracked {
  wc: WebContents
  instanceId: string
  key?: string
  // Dos aplicaciones seguidas (carga + edición) no deben solaparse, o una copia del CSS
  // quedaría sin poder quitarse.
  queue: Promise<void>
}

const tracked = new Map<number, Tracked>()
let cssFor: (instanceId: string) => string = () => ''

export function initCustomCss(lookup: (instanceId: string) => string): void {
  cssFor = lookup
}

async function applyNow(t: Tracked, fresh: boolean): Promise<void> {
  const { wc } = t
  if (wc.isDestroyed()) return
  // Una página nueva ya no lleva el CSS anterior; en la misma, hay que quitarlo.
  if (t.key && !fresh) await wc.removeInsertedCSS(t.key).catch(() => undefined)
  t.key = undefined
  const css = cssFor(t.instanceId)
  if (css) t.key = await wc.insertCSS(css).catch(() => undefined)
}

function apply(t: Tracked, fresh: boolean): void {
  t.queue = t.queue.then(() => applyNow(t, fresh)).catch(() => undefined)
}

export function trackCustomCss(wc: WebContents, instanceId: string): void {
  const t: Tracked = { wc, instanceId, queue: Promise.resolve() }
  tracked.set(wc.id, t)
  wc.on('dom-ready', () => apply(t, true))
  wc.once('destroyed', () => tracked.delete(t.wc.id))
}

export function refreshCustomCss(instanceId: string): void {
  for (const t of tracked.values()) if (t.instanceId === instanceId) apply(t, false)
}
