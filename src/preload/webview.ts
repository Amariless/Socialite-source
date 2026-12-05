import { ipcRenderer } from 'electron'

// Este script se inyecta dentro de CADA red social embebida (WhatsApp, Gmail, etc).
// Su único trabajo: detectar el contador de "no leídos" a partir del <title> de la
// página, para mostrarlo como insignia en la barra lateral y en el icono de la app.
//
// A propósito NO tocamos la Notification API aquí. Antes lo hacíamos (sustituíamos
// `window.Notification` por una clase propia para poder silenciar avisos), pero
// algunos sitios (WhatsApp Web, Discord) hacen comprobaciones de compatibilidad de
// navegador que detectan ese tipo de sustitución y responden mostrando un aviso de
// "actualiza tu navegador" o se quedan colgados cargando. El silenciado de
// notificaciones por-red se resuelve ahora del lado de Electron (permiso de
// notificaciones concedido/denegado por sesión, ver main/index.ts), que es
// indistinguible de un Chrome real donde el usuario denegó el permiso.

const UNREAD_PATTERN = /\((\d{1,4})\)/

function extractUnread(title: string): number {
  const match = title.match(UNREAD_PATTERN)
  if (!match) return 0
  const n = parseInt(match[1], 10)
  return Number.isFinite(n) ? n : 0
}

// Último valor enviado: el título cambia constantemente (animaciones, "escribiendo…")
// y no hace falta molestar al proceso principal si el número no cambió.
let lastReported = -1

function reportTitle(): void {
  const count = extractUnread(document.title || '')
  if (count === lastReported) return
  lastReported = count
  ipcRenderer.sendToHost('socialite:unread', count)
}

function watchTitle(): void {
  reportTitle()
  const titleEl = document.querySelector('title')
  const observer = new MutationObserver(() => reportTitle())
  if (titleEl) {
    observer.observe(titleEl, { childList: true, characterData: true, subtree: true })
  }
  // Algunos SPA reemplazan el <title> completo o tardan en montarlo: reintenta un rato.
  let tries = 0
  const retry = window.setInterval(() => {
    tries += 1
    const el = document.querySelector('title')
    if (el && !titleEl) {
      observer.observe(el, { childList: true, characterData: true, subtree: true })
    }
    reportTitle()
    if (tries > 20) window.clearInterval(retry)
  }, 1500)
}

window.addEventListener('DOMContentLoaded', watchTitle)
if (document.readyState !== 'loading') watchTitle()

// Enlaces a otro sitio desde una RED → pestaña de navegador de la app, con un clic normal
// (no solo clic derecho). En las pestañas del navegador no se toca nada: allí los clics
// son de la página, como en cualquier navegador. No podemos confiar en window.open()/target=_blank: varias páginas
// (WhatsApp Web entre ellas) manejan el clic con su propio router en vez de dejar que
// el enlace navegue de verdad, así que nunca llega a pedirle una ventana nueva a
// Electron. En cambio, un clic real SIEMPRE dispara este evento del DOM — lo
// interceptamos en fase de captura (antes de que el propio sitio lo procese) y, si el
// enlace apunta a OTRO origen (no al propio sitio: eso sigue navegando normal, como
// dentro de Gmail o WhatsApp), avisamos al host para que lo abra como pestaña.
// La marca es BROWSER_TAB_ARG (shared/types). Se escribe tal cual porque este preload va
// aislado (sandbox) y no puede cargar módulos aparte.
const isBrowserTab = process.argv.includes('--socialite-browser-tab')

if (!isBrowserTab) document.addEventListener(
  'click',
  (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return
    const target = e.target as Element | null
    const link = target?.closest?.('a[href]') as HTMLAnchorElement | null
    if (!link) return
    let url: URL
    try {
      url = new URL(link.href, document.baseURI)
    } catch {
      return
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return
    if (url.origin === location.origin) return
    e.preventDefault()
    e.stopPropagation()
    ipcRenderer.sendToHost('socialite:open-link', url.href)
  },
  true
)

// Botones laterales del ratón (atrás = 3, adelante = 4): dentro de un <webview> no hacen
// nada por sí solos, así que se los pasamos al host para que navegue el historial.
window.addEventListener(
  'mouseup',
  (e) => {
    if (e.button !== 3 && e.button !== 4) return
    e.preventDefault()
    ipcRenderer.sendToHost('socialite:nav', e.button === 3 ? 'back' : 'forward')
  },
  true
)
