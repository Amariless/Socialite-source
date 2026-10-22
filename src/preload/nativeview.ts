import { ipcRenderer } from 'electron'

// Igual que preload/webview.ts (ver ese archivo para el porqué de no tocar la
// Notification API), pero para servicios embebidos como WebContentsView en vez de
// <webview>: aquí no existe `sendToHost`, así que hablamos directo con el proceso
// principal por IPC normal. El instanceId llega vía `additionalArguments` porque un
// WebContentsView no tiene el concepto de "host" al que enviarle mensajes.

const instanceId = process.argv.find((a) => a.startsWith('--socialite-instance='))?.split('=')[1] ?? ''

const UNREAD_PATTERN = /\((\d{1,4})\)/

function extractUnread(title: string): number {
  const match = title.match(UNREAD_PATTERN)
  if (!match) return 0
  const n = parseInt(match[1], 10)
  return Number.isFinite(n) ? n : 0
}

function reportTitle(): void {
  if (!instanceId) return
  const count = extractUnread(document.title || '')
  ipcRenderer.send('nativeview:unread-update', instanceId, count)
}

function watchTitle(): void {
  reportTitle()
  const titleEl = document.querySelector('title')
  const observer = new MutationObserver(() => reportTitle())
  if (titleEl) {
    observer.observe(titleEl, { childList: true, characterData: true, subtree: true })
  }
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

// Mismo interceptor de enlaces externos que preload/webview.ts (ver ese archivo para el
// porqué), adaptado a que aquí no hay `sendToHost` — se avisa al proceso principal por
// IPC normal, que es quien reenvía al renderer para abrir la pestaña.
document.addEventListener(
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
    ipcRenderer.send('nativeview:open-link', url.href)
  },
  true
)
