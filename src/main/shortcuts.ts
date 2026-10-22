// Atajos "de navegador" (Ctrl+T, Ctrl+W...) reconocidos tanto si el foco está en la
// propia app como dentro de un <webview> (ver el porqué del segundo caso en
// did-attach-webview, más abajo). Centralizado en un solo sitio para no tener dos
// listas de combinaciones que se puedan desincronizar.
export function browserShortcutFromInput(input: Electron.Input): string | null {
  if (input.type !== 'keyDown') return null
  const cmd = input.control || input.meta
  const key = input.key.toLowerCase()
  if (cmd && key === 't' && !input.shift) return 'new-tab'
  if (cmd && key === 't' && input.shift) return 'reopen-tab'
  if (cmd && key === 'w') return 'close-tab'
  if (cmd && key === 'l') return 'focus-address'
  if (cmd && key === 'r') return 'reload'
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
