import { webContents, type WebContents } from 'electron'
import { BROWSER_TAB_INSTANCE_ID, PRIVATE_TAB_INSTANCE_ID, type ZoomAction, type ZoomState, type ZoomTarget } from '../shared/types'
import { hostOf, stepZoom } from '../shared/browser'
import { getSavedZoom, setSavedZoom } from './browserData'
import { getSettings } from './settings'
import { browserShortcutFromInput } from './shortcuts'

// Zoom de las páginas (redes, pestañas y vistas nativas): Ctrl + rueda, teclado y menú. Se
// recuerda entre arranques: en el navegador por sitio y perfil; en las redes, por red. Las
// pestañas privadas solo lo recuerdan mientras la app está abierta.

interface Owner {
  profileId: string
  instanceId: string
}

const guests = new Map<number, Owner>()
const privateZoom = new Map<string, number>()
let listener: ((state: ZoomState) => void) | null = null

export function onZoomChanged(cb: (state: ZoomState) => void): void {
  listener = cb
}

const isBrowserTab = (owner: Owner): boolean => owner.instanceId === BROWSER_TAB_INSTANCE_ID || owner.instanceId === PRIVATE_TAB_INSTANCE_ID

// Bajo qué nombre se guarda el zoom de esta página (null: no hay nada que ampliar).
function keyFor(owner: Owner, url: string): string | null {
  if (!/^https?:/i.test(url)) return null
  if (!isBrowserTab(owner)) return `s:${owner.instanceId}`
  return `${owner.instanceId === PRIVATE_TAB_INSTANCE_ID ? 'p' : 'b'}:${owner.profileId}:${hostOf(url)}`
}

const baseFor = (owner: Owner): number => (isBrowserTab(owner) ? getSettings().defaultZoom : 1)

function saved(key: string): number | undefined {
  return key.startsWith('p:') ? privateZoom.get(key) : getSavedZoom(key)
}

function save(key: string, factor: number | null): void {
  if (!key.startsWith('p:')) setSavedZoom(key, factor)
  else if (factor === null) privateZoom.delete(key)
  else privateZoom.set(key, factor)
}

// Pone en la página el zoom que le toca y avisa a la interfaz.
function apply(id: number, user = false): void {
  const owner = guests.get(id)
  const wc = webContents.fromId(id)
  if (!owner || !wc || wc.isDestroyed()) return
  const key = keyFor(owner, wc.getURL())
  if (!key) return
  const base = baseFor(owner)
  const factor = saved(key) ?? base
  if (Math.abs(wc.getZoomFactor() - factor) > 0.001) wc.setZoomFactor(factor)
  listener?.({ wcId: id, instanceId: isBrowserTab(owner) ? undefined : owner.instanceId, factor, base, user })
}

function change(id: number, action: ZoomAction): void {
  const owner = guests.get(id)
  const wc = webContents.fromId(id)
  if (!owner || !wc || wc.isDestroyed()) return
  const key = keyFor(owner, wc.getURL())
  if (!key) return
  const base = baseFor(owner)
  const next = action === 'reset' ? base : stepZoom(saved(key) ?? base, action)
  save(key, Math.abs(next - base) < 0.001 ? null : next)
  // El mismo sitio abierto en otras pestañas cambia a la vez, como en cualquier navegador.
  for (const [other, o] of guests) {
    if (other === id) continue
    const view = webContents.fromId(other)
    if (view && !view.isDestroyed() && keyFor(o, view.getURL()) === key) apply(other)
  }
  apply(id, true)
}

export function changeZoom(target: ZoomTarget, action: ZoomAction): void {
  if (typeof target.wcId === 'number') return change(target.wcId, action)
  for (const [id, owner] of guests) {
    if (owner.instanceId === target.instanceId) return change(id, action)
  }
}

// Tras cambiar el zoom predeterminado en los ajustes.
export function reapplyZoom(): void {
  for (const id of guests.keys()) apply(id)
}

// `ownKeys`: las vistas nativas no reenvían los atajos a la interfaz, así que Ctrl +/-/0 se
// atienden aquí mismo.
export function attachZoom(wc: WebContents, owner: Owner, ownKeys = false): void {
  const id = wc.id
  if (guests.has(id)) return
  guests.set(id, owner)
  wc.once('destroyed', () => guests.delete(id))
  wc.on('did-navigate', () => apply(id))
  wc.on('dom-ready', () => apply(id))
  // Ctrl + rueda del ratón (o pellizco en el panel táctil).
  wc.on('zoom-changed', (_e, direction) => change(id, direction === 'in' ? 'in' : 'out'))
  if (ownKeys) {
    wc.on('before-input-event', (event, input) => {
      const action = browserShortcutFromInput(input)
      if (action !== 'zoom-in' && action !== 'zoom-out' && action !== 'zoom-reset') return
      event.preventDefault()
      change(id, action === 'zoom-in' ? 'in' : action === 'zoom-out' ? 'out' : 'reset')
    })
  }
}
