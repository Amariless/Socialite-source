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
