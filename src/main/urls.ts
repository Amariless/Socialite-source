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
