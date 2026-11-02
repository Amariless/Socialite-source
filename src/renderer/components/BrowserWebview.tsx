import { memo, useEffect, useRef, useState } from 'react'
import { navigateHistory } from '../lib/webview'
import { useStore, type BrowserTab } from '../state/store'
import { BROWSER_TAB_INSTANCE_ID } from '../../shared/types'

export interface BrowserNavHandle {
  back: () => void
  forward: () => void
  reload: () => void
  goTo: (url: string) => void
  // Pasa el foco del teclado a la propia página (tras buscar en la barra de dirección).
  focus: () => void
  canGoBack: boolean
  canGoForward: boolean
}

interface Props {
  profileId: string
  tab: BrowserTab
  preloadUrl: string
  visible: boolean
  onUpdate: (id: string, patch: Partial<BrowserTab>) => void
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

function BrowserWebview({ profileId, tab, preloadUrl, visible, onUpdate, registerNav }: Props): JSX.Element {
  const webviewRef = useRef<Electron.WebviewTag | null>(null)
  const [partition, setPartition] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    // Todas las pestañas de un mismo perfil comparten una sesión (como un navegador
    // normal: cookies e inicio de sesión compartidos entre pestañas del mismo perfil).
    window.socialite.registerPartition(profileId, BROWSER_TAB_INSTANCE_ID).then((p) => {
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
      onUpdate(tab.id, { loading: true })
    }
    function onDidStopLoading(): void {
      onUpdate(tab.id, { loading: false })
    }
    function onPageTitleUpdated(e: Electron.PageTitleUpdatedEvent): void {
      onUpdate(tab.id, { title: e.title })
    }
    function onPageFaviconUpdated(e: Electron.PageFaviconUpdatedEvent): void {
      onUpdate(tab.id, { favicon: e.favicons[0] })
    }
    // canGoBack()/canGoForward() lanzan una excepción si el <webview> todavía no se
    // adjuntó a su guest (pasa si se llaman justo al montar, antes de "dom-ready") — y
    // como esto corría dentro de un efecto sin capturar el error, React se quedaba sin
    // límite de error alrededor y desmontaba TODA la app (pantalla en negro, nada
    // responde). Lo envolvemos en try/catch para que, en el peor caso, solo falle la
    // detección de "puede ir atrás/adelante" y no la app entera.
    function safeCall<T>(fn: (() => T) | undefined, fallback: T): T {
      if (!fn) return fallback
      try {
        return fn()
      } catch {
        return fallback
      }
    }
    function refreshNav(): void {
      registerNav(tab.id, {
        back: () => el?.goBack(),
        forward: () => el?.goForward(),
        reload: () => el?.reload(),
        goTo: (url: string) => el?.loadURL(normalizeUrl(url)),
        focus: () => el?.focus(),
        canGoBack: safeCall(() => el!.canGoBack(), false),
        canGoForward: safeCall(() => el!.canGoForward(), false)
      })
    }
    function onDomReady(): void {
      refreshNav()
    }
    function onDidNavigate(e: Electron.DidNavigateEvent): void {
      onUpdate(tab.id, { url: e.url })
      refreshNav()
    }
    function onDidNavigateInPage(e: Electron.DidNavigateInPageEvent): void {
      onUpdate(tab.id, { url: e.url })
      refreshNav()
    }
    function onIpcMessage(e: Electron.IpcMessageEvent): void {
      if (e.channel === 'socialite:nav') {
        navigateHistory(e.args?.[0] === 'forward' ? 'forward' : 'back')
      }
      if (e.channel === 'socialite:open-link') {
        useStore.getState().openNewBrowserTab(e.args?.[0] as string)
      }
    }

    el.addEventListener('ipc-message', onIpcMessage)
    el.addEventListener('did-start-loading', onDidStartLoading)
    el.addEventListener('did-stop-loading', onDidStopLoading)
    el.addEventListener('page-title-updated', onPageTitleUpdated)
    el.addEventListener('page-favicon-updated', onPageFaviconUpdated)
    el.addEventListener('dom-ready', onDomReady)
    el.addEventListener('did-navigate', onDidNavigate)
    el.addEventListener('did-navigate-in-page', onDidNavigateInPage)

    // Registro inicial "a ciegas" (sin canGoBack/canGoForward reales, se corrigen en
    // cuanto llegue el primer dom-ready) para que los botones existan desde ya.
    registerNav(tab.id, {
      back: () => el?.goBack(),
      forward: () => el?.goForward(),
      reload: () => el?.reload(),
      goTo: (url: string) => el?.loadURL(normalizeUrl(url)),
      focus: () => el?.focus(),
      canGoBack: false,
      canGoForward: false
    })

    return () => {
      el.removeEventListener('ipc-message', onIpcMessage)
      el.removeEventListener('did-start-loading', onDidStartLoading)
      el.removeEventListener('did-stop-loading', onDidStopLoading)
      el.removeEventListener('page-title-updated', onPageTitleUpdated)
      el.removeEventListener('page-favicon-updated', onPageFaviconUpdated)
      el.removeEventListener('dom-ready', onDomReady)
      el.removeEventListener('did-navigate', onDidNavigate)
      el.removeEventListener('did-navigate-in-page', onDidNavigateInPage)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [partition])

  if (!partition) return <></>

  return (
    <div style={{ position: 'absolute', inset: 0, display: visible ? 'block' : 'none' }}>
      <webview
        ref={webviewRef}
        src={tab.url}
        partition={partition}
        preload={preloadUrl}
        allowpopups
        style={{ width: '100%', height: '100%', display: 'flex' }}
      />
    </div>
  )
}

export default memo(BrowserWebview)
