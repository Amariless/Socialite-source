// Solo http(s) llega a pestañas, al navegador del sistema o a un proceso hijo: una página
// no puede mandarnos `file://`, `smb://` ni protocolos del sistema con un enlace. mailto:
// se permite solo para abrirlo con el gestor de correo del sistema.
export function safeHttpUrl(raw: unknown, allowMailto = false): string | null {
  if (typeof raw !== 'string') return null
  try {
    const u = new URL(raw)
    if (u.protocol === 'http:' || u.protocol === 'https:') return u.toString()
    if (allowMailto && u.protocol === 'mailto:') return u.toString()
  } catch {
    /* URL inválida */
  }
  return null
}

// Qué se hace con una ventana que pide una página. `window`: es un popup (window.open con
// tamaño), como los de «Entrar con…», que necesita ser una ventana de verdad con la misma sesión
// y `window.opener` para devolver el resultado. `tab`: un enlace normal. Sin un clic o una tecla
// recientes no se abre nada (anuncios).
export function popupKind(url: string, disposition: string, features: string, recentGesture: boolean): 'window' | 'tab' | 'deny' {
  if (!recentGesture) return 'deny'
  const popup = disposition === 'new-window' && features !== '' && !/noopener|noreferrer/.test(features)
  if (popup && (url === '' || url === 'about:blank' || safeHttpUrl(url))) return 'window'
  return safeHttpUrl(url) ? 'tab' : 'deny'
}

// Un nombre o una dirección que solo existe en tu equipo o tu red (intranet, router, servidor
// casero): ningún servicio de fuera sabe nada de él y no hay por qué contárselo.
export function isLocalHost(host: string): boolean {
  const h = host.toLowerCase().replace(/\.$/, '')
  return !h.includes('.') || /^[\d.]+$/.test(h) || h.startsWith('[') || /\.(local|localhost|lan|internal|home\.arpa|test)$/.test(h)
}
