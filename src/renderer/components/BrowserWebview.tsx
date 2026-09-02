import { useEffect, useRef, useState } from 'react'
import type { BrowserTab } from '../state/store'

export interface BrowserNavHandle {
  back: () => void
  forward: () => void
  reload: () => void
  goTo: (url: string) => void
  canGoBack: boolean
  canGoForward: boolean
}

interface Props {
  profileId: string
  tab: BrowserTab
  visible: boolean
  onUpdate: (patch: Partial<BrowserTab>) => void
  registerNav: (id: string, handle: BrowserNavHandle) => void
}

function normalizeUrl(input: string): string {
  const trimmed = input.trim()
  if (!trimmed) return 'https://www.google.com'
  const looksLikeUrl = /^https?:\/\//i.test(trimmed) || (/^[\w-]+(\.[\w-]+)+([:/?#].*)?$/i.test(trimmed) && !trimmed.includes(' '))
  if (looksLikeUrl) return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
  return `https://www.google.com/search?q=${encodeURIComponent(trimmed)}`
}

export { normalizeUrl }

export default function BrowserWebview({ profileId, tab, visible, onUpdate, registerNav }: Props): JSX.Element {
  const webviewRef = useRef<Electron.WebviewTag | null>(null)
  const [partition, setPartition] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    // Todas las pestañas de un mismo perfil comparten una sesión (como un navegador
    // normal: cookies e inicio de sesión compartidos entre pestañas del mismo perfil).
    window.socialite.registerPartition(profileId, '__browser__').then((p) => {
      if (!cancelled) setPartition(p)
    })
    return () => {
      cancelled = true
    }
  }, [profileId])

  useEffect(() => {
    const el = webviewRef.current
    if (!el) return

    function onDidStartLoading(): void {
      onUpdate({ loading: true })
    }
    function onDidStopLoading(): void {
      onUpdate({ loading: false })
    }
    function onPageTitleUpdated(e: Electron.PageTitleUpdatedEvent): void {
      onUpdate({ title: e.title })
    }
    function onPageFaviconUpdated(e: Electron.PageFaviconUpdatedEvent): void {
      onUpdate({ favicon: e.favicons[0] })
    }
    function refreshNav(): void {
      registerNav(tab.id, {
        back: () => el?.goBack(),
        forward: () => el?.goForward(),
        reload: () => el?.reload(),
        goTo: (url: string) => el?.loadURL(normalizeUrl(url)),
        canGoBack: el?.canGoBack?.() ?? false,
        canGoForward: el?.canGoForward?.() ?? false
      })
    }
    function onDidNavigate(e: Electron.DidNavigateEvent): void {
      onUpdate({ url: e.url })
      refreshNav()
    }
    function onDidNavigateInPage(e: Electron.DidNavigateInPageEvent): void {
      onUpdate({ url: e.url })
      refreshNav()
    }

    el.addEventListener('did-start-loading', onDidStartLoading)
    el.addEventListener('did-stop-loading', onDidStopLoading)
    el.addEventListener('page-title-updated', onPageTitleUpdated as any)
    el.addEventListener('page-favicon-updated', onPageFaviconUpdated as any)
    el.addEventListener('did-navigate', onDidNavigate as any)
    el.addEventListener('did-navigate-in-page', onDidNavigateInPage as any)

    refreshNav()

    return () => {
      el.removeEventListener('did-start-loading', onDidStartLoading)
      el.removeEventListener('did-stop-loading', onDidStopLoading)
      el.removeEventListener('page-title-updated', onPageTitleUpdated as any)
      el.removeEventListener('page-favicon-updated', onPageFaviconUpdated as any)
      el.removeEventListener('did-navigate', onDidNavigate as any)
      el.removeEventListener('did-navigate-in-page', onDidNavigateInPage as any)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [partition])

  if (!partition) return <></>

  return (
    <div style={{ position: 'absolute', inset: 0, display: visible ? 'block' : 'none' }}>
      <webview ref={webviewRef} src={tab.url} partition={partition} allowpopups style={{ width: '100%', height: '100%', display: 'flex' }} />
    </div>
  )
}
