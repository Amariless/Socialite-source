// Atajos "de navegador" (Ctrl+T, Ctrl+W...) reconocidos tanto si el foco está en la
// propia app como dentro de un <webview> (ver el porqué del segundo caso en
// did-attach-webview, más abajo). Centralizado en un solo sitio para no tener dos
// listas de combinaciones que se puedan desincronizar.
//
// `browserView` = se está viendo el panel de navegador. Los atajos que solo tienen sentido
// ahí (marcadores, historial, imprimir…) no se interceptan fuera de él, para no quitarle
// Ctrl+D, Ctrl+P y compañía a las webs de las redes.
export function browserShortcutFromInput(input: Electron.Input, browserView = false): string | null {
  if (input.type !== 'keyDown') return null
  const cmd = input.control || input.meta
  const key = input.key.toLowerCase()
  if (cmd && key === 't' && !input.shift) return 'new-tab'
  if (cmd && key === 't' && input.shift) return 'reopen-tab'
  if (cmd && key === 'w') return 'close-tab'
  if (cmd && key === 'l') return 'focus-address'
  if (cmd && key === 'r') return input.shift ? 'hard-reload' : 'reload'
  if (!cmd && !input.alt && !input.shift && key === 'f5') return 'reload'
  if (cmd && input.shift && key === 'n') return 'private-tab'
  if (browserView && cmd && !input.shift && key === 'd') return 'bookmark'
  if (browserView && cmd && !input.shift && key === 'h') return 'history'
  if (browserView && cmd && !input.shift && key === 'j') return 'downloads'
  if (browserView && cmd && input.shift && key === 'o') return 'bookmarks-manager'
  if (browserView && cmd && input.shift && key === 'a') return 'tab-list'
  if (browserView && cmd && !input.shift && key === 'p') return 'print'
  if (cmd && key === 'tab' && !input.shift) return 'next-tab'
  if (cmd && key === 'tab' && input.shift) return 'prev-tab'
  // Alt+1..9 salta a la N-ésima red del perfil (Ctrl+1..9 lo usan muchas webs, p.ej. Slack).
  if (input.alt && !cmd && !input.shift && /^[1-9]$/.test(key)) return `service-${key}`
  if (cmd && key === 'f') return 'find'
  if (cmd && (key === '=' || key === '+')) return 'zoom-in'
  if (cmd && key === '-') return 'zoom-out'
  if (cmd && key === '0') return 'zoom-reset'
  if (input.alt && key === 'arrowleft') return 'back'
  if (input.alt && key === 'arrowright') return 'forward'
  return null
}
