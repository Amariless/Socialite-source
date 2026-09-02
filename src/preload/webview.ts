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

function reportTitle(): void {
  const count = extractUnread(document.title || '')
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
