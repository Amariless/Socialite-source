import { DEFAULT_TABLE, buildShortcutTable, shortcutForKey, type CustomShortcuts, type ShortcutTable } from '../shared/shortcuts'

// Atajos "de navegador" (Ctrl+T, Ctrl+W...) reconocidos tanto si el foco está en la
// propia app como dentro de un <webview> (ver el porqué del segundo caso en
// did-attach-webview, en index.ts). La lista y las combinaciones están en
// shared/shortcuts.ts, y el usuario puede cambiarlas en Ajustes.
//
// `browserView` = se está viendo el panel de navegador. Los atajos que solo tienen sentido
// ahí (marcadores, historial, imprimir…) no se interceptan fuera de él, para no quitarle
// Ctrl+D, Ctrl+P y compañía a las webs de las redes.
let table: ShortcutTable = DEFAULT_TABLE
// Mientras se graba una combinación nueva en Ajustes no se intercepta nada.
let paused = false

export function setCustomShortcuts(custom: CustomShortcuts): void {
  table = buildShortcutTable(custom)
}

export function setShortcutsPaused(value: boolean): void {
  paused = value
}

export function browserShortcutFromInput(input: Electron.Input, browserView = false): string | null {
  if (paused || input.type !== 'keyDown') return null
  return shortcutForKey({ key: input.key, control: input.control, meta: input.meta, alt: input.alt, shift: input.shift }, table, browserView)
}
