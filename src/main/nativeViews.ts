import { BrowserWindow, WebContentsView } from 'electron'
import { join } from 'path'

// Vistas embebidas "de verdad" (WebContentsView, el reemplazo moderno de <webview> que
// recomienda el propio Electron) para servicios que bloquean el inicio de sesión dentro
// de un <webview> — hoy en día, Gmail y Outlook. Se comportan igual que cualquier otra
// red para el usuario (misma sesión por perfil+servicio, mismos permisos, mismo
// bloqueo de rastreadores), solo cambia el mecanismo de embebido.

interface Entry {
  view: WebContentsView
  instanceId: string
}

const views = new Map<string, Entry>()

function preloadPath(): string {
  return join(__dirname, '../preload/nativeview.js')
}

export function createNativeView(win: BrowserWindow, instanceId: string, partition: string, url: string, userAgent: string): void {
  if (views.has(instanceId)) return

  const view = new WebContentsView({
    webPreferences: {
      partition,
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false,
      preload: preloadPath(),
      additionalArguments: [`--socialite-instance=${instanceId}`]
    }
  })
  view.setVisible(false)
  view.webContents.setUserAgent(userAgent)
  view.webContents.setWindowOpenHandler(({ url: targetUrl }) => {
    view.webContents.loadURL(targetUrl)
    return { action: 'deny' }
  })

  win.contentView.addChildView(view)
  view.webContents.loadURL(url)

  views.set(instanceId, { view, instanceId })

  win.once('closed', () => {
    views.delete(instanceId)
  })
}

export function setNativeViewBounds(instanceId: string, bounds: { x: number; y: number; width: number; height: number }): void {
  views.get(instanceId)?.view.setBounds(bounds)
}

export function setNativeViewVisible(instanceId: string, visible: boolean): void {
  views.get(instanceId)?.view.setVisible(visible)
}

export function reloadNativeView(instanceId: string): void {
  views.get(instanceId)?.view.webContents.reload()
}

export function resetNativeView(instanceId: string, url: string): void {
  views.get(instanceId)?.view.webContents.loadURL(url)
}

export function destroyNativeView(win: BrowserWindow, instanceId: string): void {
  const entry = views.get(instanceId)
  if (!entry) return
  win.contentView.removeChildView(entry.view)
  ;(entry.view.webContents as unknown as { close?: () => void }).close?.()
  views.delete(instanceId)
}

export function hasNativeView(instanceId: string): boolean {
  return views.has(instanceId)
}

