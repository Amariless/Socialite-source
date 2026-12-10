import type { TKey } from './i18n'

// Atajos de teclado de la app: su lista, las combinaciones por defecto y cómo se reconoce
// una tecla. Lo usan el proceso principal (que intercepta las teclas, también las que se
// pulsan dentro de una red) y los ajustes (que dejan cambiarlas), así que vive aquí.

export type ShortcutId =
  | 'new-tab'
  | 'reopen-tab'
  | 'private-tab'
  | 'close-tab'
  | 'next-tab'
  | 'prev-tab'
  | 'focus-address'
  | 'reload'
  | 'hard-reload'
  | 'find'
  | 'zoom-in'
  | 'zoom-out'
  | 'zoom-reset'
  | 'back'
  | 'forward'
  | 'bookmark'
  | 'bookmarks-manager'
  | 'history'
  | 'downloads'
  | 'tab-list'
  | 'print'
  | 'always-on-top'
  | 'service-1'
  | 'service-2'
  | 'service-3'
  | 'service-4'
  | 'service-5'
  | 'service-6'
  | 'service-7'
  | 'service-8'
  | 'service-9'

export interface ShortcutDef {
  id: ShortcutId
  label: TKey
  defaults: string[]
  // Solo tiene sentido viendo el navegador (para no quitarle Ctrl+D o Ctrl+P a las webs
  // de las redes).
  browserOnly?: boolean
  // No se puede cambiar desde Ajustes.
  fixed?: boolean
}

const def = (id: ShortcutId, label: TKey, defaults: string[], extra: Partial<ShortcutDef> = {}): ShortcutDef => ({ id, label, defaults, ...extra })

export const SHORTCUT_DEFS: ShortcutDef[] = [
  def('new-tab', 'sc.newTab', ['Ctrl+T']),
  def('reopen-tab', 'sc.reopenTab', ['Ctrl+Shift+T']),
  def('private-tab', 'sc.privateTab', ['Ctrl+Shift+N']),
  def('close-tab', 'sc.closeTab', ['Ctrl+W']),
  def('next-tab', 'sc.nextTab', ['Ctrl+Tab']),
  def('prev-tab', 'sc.prevTab', ['Ctrl+Shift+Tab']),
  def('focus-address', 'sc.focusAddress', ['Ctrl+L']),
  def('reload', 'sc.reload', ['Ctrl+R', 'F5']),
  def('hard-reload', 'sc.hardReload', ['Ctrl+Shift+R']),
  def('find', 'sc.find', ['Ctrl+F']),
  def('zoom-in', 'sc.zoomIn', ['Ctrl++']),
  def('zoom-out', 'sc.zoomOut', ['Ctrl+-']),
  def('zoom-reset', 'sc.zoomReset', ['Ctrl+0']),
  def('back', 'sc.back', ['Alt+Left']),
  def('forward', 'sc.forward', ['Alt+Right']),
  def('bookmark', 'sc.bookmark', ['Ctrl+D'], { browserOnly: true }),
  def('bookmarks-manager', 'sc.bookmarksManager', ['Ctrl+Shift+O'], { browserOnly: true }),
  def('history', 'sc.history', ['Ctrl+H'], { browserOnly: true }),
  def('downloads', 'sc.downloads', ['Ctrl+J'], { browserOnly: true }),
  def('tab-list', 'sc.tabList', ['Ctrl+Shift+A'], { browserOnly: true }),
  def('print', 'sc.print', ['Ctrl+P'], { browserOnly: true }),
  def('always-on-top', 'sc.alwaysOnTop', []),
  // Alt+1…9 salta a la N-ésima red (Ctrl+1…9 lo usan muchas webs, p. ej. Slack).
  ...(['1', '2', '3', '4', '5', '6', '7', '8', '9'] as const).map((n) => def(`service-${n}`, 'sc.service', [`Alt+${n}`], { fixed: true }))
]

export interface KeyLike {
  key: string
  control?: boolean
  meta?: boolean
  alt?: boolean
  shift?: boolean
}

const NAMES: Record<string, string> = { ArrowLeft: 'Left', ArrowRight: 'Right', ArrowUp: 'Up', ArrowDown: 'Down', Escape: 'Esc', Delete: 'Del', ' ': 'Space', '=': '+' }
const MODIFIER_KEYS = new Set(['Control', 'Shift', 'Alt', 'Meta', 'AltGraph', 'Dead', 'Unidentified', 'OS'])

// "Ctrl+Shift+T", "Alt+Left", "F5"... Ctrl y Meta cuentan igual (como siempre). Con "+" y "="
// no se mira Shift: en unos teclados el "+" lleva Shift y en otros no.
export function comboFromKey(e: KeyLike): string | null {
  if (MODIFIER_KEYS.has(e.key)) return null
  const key = NAMES[e.key] ?? (e.key.length === 1 ? e.key.toUpperCase() : e.key)
  const parts: string[] = []
  if (e.control || e.meta) parts.push('Ctrl')
  if (e.alt) parts.push('Alt')
  if (e.shift && key !== '+') parts.push('Shift')
  parts.push(key)
  return parts.join('+')
}

const F_KEY = /^F([1-9]|1[0-2])$/

// Una combinación asignable: con Ctrl o Alt (si no, robaría las letras al escribir), o una
// tecla de función sola.
const COMBO = /^((?:Ctrl\+)?(?:Alt\+)?(?:Shift\+)?)(.+)$/

export function isValidCombo(combo: unknown): combo is string {
  if (typeof combo !== 'string' || combo.length > 40) return false
  const m = COMBO.exec(combo)
  if (!m) return false
  const [, mods, key] = m
  // La tecla es una sola (o un nombre como "Tab"), nunca otro modificador ni "A+B".
  if ((key.length > 1 && key.includes('+')) || ['Ctrl', 'Alt', 'Shift', 'Meta'].includes(key)) return false
  if (F_KEY.test(key)) return true
  return mods.includes('Ctrl') || mods.includes('Alt')
}

// El buscador de la app, el atajo global y las de editar texto no se pueden reasignar.
export const RESERVED_COMBOS = new Set(['Ctrl+K', 'Ctrl+Shift+Space', 'Ctrl+C', 'Ctrl+V', 'Ctrl+X', 'Ctrl+A', 'Ctrl+Z', 'Ctrl+Shift+Z', 'Ctrl+Y', 'Ctrl+Shift+V', 'Ctrl+,'])

// Lo que el usuario ha cambiado: id → combinación ('' = sin atajo).
export type CustomShortcuts = Record<string, string>

const EDITABLE = new Set(SHORTCUT_DEFS.filter((d) => !d.fixed).map((d) => d.id as string))

// Combinaciones que están en uso, por acción: las elegidas por el usuario y, en las
// acciones que no tocó, las de siempre.
export function effectiveCombos(id: ShortcutId, custom: CustomShortcuts = {}): string[] {
  if (id in custom) return custom[id] ? [custom[id]] : []
  return SHORTCUT_DEFS.find((d) => d.id === id)?.defaults ?? []
}

// Qué otra acción usa ya esta combinación (para avisar antes de pisarla).
export function conflictWith(combo: string, id: ShortcutId, custom: CustomShortcuts = {}): ShortcutId | null {
  for (const d of SHORTCUT_DEFS) {
    if (d.id !== id && effectiveCombos(d.id, custom).includes(combo)) return d.id
  }
  return null
}

// Solo ids conocidos y editables, combinaciones válidas y sin repetir.
export function sanitizeShortcuts(raw: unknown): CustomShortcuts {
  const out: CustomShortcuts = {}
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out
  const used = new Set<string>()
  for (const [id, combo] of Object.entries(raw as Record<string, unknown>)) {
    if (!EDITABLE.has(id)) continue
    if (combo === '') {
      out[id] = ''
      continue
    }
    if (!isValidCombo(combo) || used.has(combo) || RESERVED_COMBOS.has(combo)) continue
    used.add(combo)
    out[id] = combo
  }
  return out
}

export type ShortcutTable = Map<string, ShortcutId>

export function buildShortcutTable(custom: CustomShortcuts = {}): ShortcutTable {
  const table: ShortcutTable = new Map()
  // Primero las elegidas, para que una combinación nueva gane a la de siempre.
  for (const d of SHORTCUT_DEFS) if (d.id in custom) for (const c of effectiveCombos(d.id, custom)) table.set(c, d.id)
  for (const d of SHORTCUT_DEFS) for (const c of effectiveCombos(d.id, custom)) if (!table.has(c)) table.set(c, d.id)
  return table
}

export const DEFAULT_TABLE = buildShortcutTable()

const BROWSER_ONLY = new Set(SHORTCUT_DEFS.filter((d) => d.browserOnly).map((d) => d.id))

export function shortcutForKey(e: KeyLike, table: ShortcutTable, browserView: boolean): ShortcutId | null {
  const combo = comboFromKey(e)
  const id = combo ? table.get(combo) : undefined
  if (!id) return null
  return BROWSER_ONLY.has(id) && !browserView ? null : id
}
