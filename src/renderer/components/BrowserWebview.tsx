import { memo, useEffect, useRef, useState } from 'react'
import { ALLOW_POPUPS, navigateHistory } from '../lib/webview'
import { useStore, type BrowserTab } from '../state/store'
import { BROWSER_TAB_INSTANCE_ID, PRIVATE_TAB_INSTANCE_ID } from '../../shared/types'
import { hostOf, loadErrorKind, resolveInput, searchUrl, WAKE_SRC } from '../../shared/browser'
import NewTabPage from './NewTabPage'
import PageError from './PageError'

export interface BrowserNavHandle {
  back: () => void
  forward: () => void
  reload: () => void
  goTo: (url: string) => void
  // Pasa el foco del teclado a la propia página (tras buscar en la barra de dirección).
  focus: () => void
  stop: () => void
  hardReload: () => void
  print: () => void
  // Descargarla de memoria ahora (aunque no haya pasado el tiempo).
  sleep: () => void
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

// ¿Hay algo escrito sin enviar? Dormir la pestaña podría perderlo.
const UNSENT_TEXT = `(() => [...document.querySelectorAll('textarea, input:not([type]), input[type=text], input[type=email], [contenteditable=""], [contenteditable=true]')]
  .some((e) => 'value' in e ? e.value !== e.defaultValue : e === document.activeElement && e.textContent.trim() !== ''))()`

// Lo escrito en la barra de dirección → URL, según el buscador elegido en los ajustes.
export function resolveTyped(input: string): string | null {
  const { searchEngine, customSearchUrl } = useStore.getState().state.settings
  return resolveInput(input, { searchEngine, customSearchUrl })
}

function BrowserWebview({ profileId, tab, preloadUrl, visible, onUpdate, registerNav }: Props): JSX.Element {
  const webviewRef = useRef<Electron.WebviewTag | null>(null)
  const [partition, setPartition] = useState<string | null>(null)
  // La dirección con la que nace el <webview>, y no cambia mientras exista. Si `src`
  // siguiera a `tab.url`, cada cambio de dirección que hace la propia página (abrir una
  // imagen en Google, pasar de vídeo…) volvería a escribir el atributo y Electron
  // recargaría la página entera. Para navegar se usa loadURL.
  const initialSrc = useRef(tab.url || 'about:blank')
  // Un <webview> cuyo proceso se cayó no se puede volver a usar: recargarlo o navegar en
  // él cierra la aplicación entera (Electron 33). Se quita y, al reintentar, nace otro.
  const crashed = tab.error?.kind === 'crashed'
  // Dormida o caída: no hay <webview>.
  const gone = crashed || !!tab.asleep
  // Hasta que existe un documento no se pinta el fondo blanco de las webs.
  const [ready, setReady] = useState(false)
  const visibleRef = useRef(visible)
  visibleRef.current = visible
  const sleepMinutes = useStore((s) => s.state.settings.tabSleepMinutes)
  // Al despertar: la dirección que tenía (por si no hubiera historial que devolverle), y no
  // apuntar otra vez la visita (volver a cargar una página dormida no es visitarla de nuevo).
  const wakeUrl = useRef('')
  const skipVisit = useRef(false)

  useEffect(() => {
    let cancelled = false
    // Todas las pestañas de un mismo perfil comparten una sesión (como un navegador
    // normal: cookies e inicio de sesión compartidos entre pestañas del mismo perfil).
    window.socialite.registerPartition(profileId, tab.private ? PRIVATE_TAB_INSTANCE_ID : BROWSER_TAB_INSTANCE_ID).then((p) => {
      if (!cancelled) setPartition(p)
    })
    return () => {
      cancelled = true
    }
  }, [profileId])

  const current = (): BrowserTab | undefined => useStore.getState().browserTabs.find((x) => x.id === tab.id)

  // Crea un <webview> nuevo: en `url` si se pide otra dirección; si no, en la que tenía.
  function revive(url?: string): void {
    const now = current()
    const target = url ?? now?.url ?? ''
    const withHistory = !url && !!now?.savedHistory
    wakeUrl.current = target
    skipVisit.current = !url && !!now?.asleep
    // Con historial nace marcada y el proceso principal le devuelve sus páginas.
    initialSrc.current = withHistory ? WAKE_SRC + tab.id : target || 'about:blank'
    onUpdate(tab.id, { url: target || 'about:blank', error: undefined, asleep: undefined, savedHistory: undefined, loading: withHistory || initialSrc.current !== 'about:blank' })
  }

  useEffect(() => {
    if (!gone) return
    setReady(false)
    onUpdate(tab.id, { wcId: undefined })
    const none = (): void => undefined
    registerNav(tab.id, {
      back: none,
      forward: none,
      reload: () => revive(),
      hardReload: () => revive(),
      stop: none,
      print: none,
      focus: none,
      sleep: none,
      goTo: (url) => {
        const target = resolveTyped(url)
        if (target) revive(target)
      },
      canGoBack: false,
      canGoForward: false
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gone])

  // Mirarla la despierta.
  useEffect(() => {
    if (visible && tab.asleep) revive()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, tab.asleep])

  // Descarga la página. Devuelve false si ahora no conviene; `asked` es que lo pidió el
  // usuario, y entonces solo se respeta que la esté mirando.
  async function sleep(asked: boolean): Promise<boolean> {
    const el = webviewRef.current
    const now = current()
    if (!el || !now || now.asleep || now.closing || now.error || visibleRef.current) return false
    try {
      if (!asked) {
        // Ancladas, sonando, cargando, con mensajes en el título o con descargas: se quedan.
        if (now.pinned || now.audible || now.loading || /^\(\d+\)/.test(now.title)) return false
        if (useStore.getState().downloads.some((d) => d.state === 'progressing')) return false
        if (await el.executeJavaScript(UNSENT_TEXT)) return false
      }
      const blank = !now.url || now.url === 'about:blank'
      const savedHistory = !blank && (await window.socialite.rememberTabHistory(tab.id, el.getWebContentsId()))
      // Mientras tanto pudo ponerse delante.
      if (visibleRef.current) return false
      onUpdate(tab.id, { asleep: true, savedHistory, loading: false, audible: false, wcId: undefined })
      return true
    } catch {
      return false
    }
  }
  const sleepRef = useRef(sleep)
  sleepRef.current = sleep

  // El reloj corre mientras no se mira; si no se puede dormir, se vuelve a intentar.
  useEffect(() => {
    if (visible || tab.asleep || !sleepMinutes) return
    let cancelled = false
    let timer = setTimeout(async function attempt() {
      if (!(await sleepRef.current(false)) && !cancelled) timer = setTimeout(attempt, 60_000)
    }, sleepMinutes * 60_000)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [visible, tab.asleep, sleepMinutes])

  useEffect(() => {
    const el = webviewRef.current
    if (!el) return

    // Solo cuenta como "cargando" un cambio de página: los marcos internos y los cambios
    // de dirección sin recarga no deben hacer parpadear la pestaña.
    function onDidStartNavigation(e: Electron.DidStartNavigationEvent): void {
      if (e.isMainFrame && !e.isInPlace && e.url !== 'about:blank' && !e.url.startsWith('chrome-error:')) onUpdate(tab.id, { loading: true, error: undefined })
    }
    function onDidFailLoad(e: Electron.DidFailLoadEvent): void {
      // -3 es una carga cancelada (otra navegación la pisó); los marcos internos no cuentan.
      if (!e.isMainFrame || e.errorCode === -3) return
      const url = e.validatedURL
      onUpdate(tab.id, { url, title: hostOf(url), favicon: undefined, loading: false, audible: false, error: { kind: loadErrorKind(e.errorCode), code: e.errorCode, url } })
      refreshNav()
    }
    function onRenderProcessGone(e: Event): void {
      if ((e as unknown as { reason?: string }).reason === 'clean-exit') return
      const url = useStore.getState().browserTabs.find((x) => x.id === tab.id)?.url ?? ''
      onUpdate(tab.id, { loading: false, audible: false, error: { kind: 'crashed', url } })
    }
    function onDidStopLoading(): void {
      onUpdate(tab.id, { loading: false })
    }
    function onPageTitleUpdated(e: Electron.PageTitleUpdatedEvent): void {
      // La página de error de Chromium no debe pisar el título ni entrar en el historial.
      if (useStore.getState().browserTabs.find((x) => x.id === tab.id)?.error) return
      onUpdate(tab.id, { title: e.title })
      if (!tab.private) window.socialite.recordVisitTitle(profileId, safeCall(() => el!.getURL(), ''), e.title)
    }
    function onMediaStarted(): void {
      onUpdate(tab.id, { audible: true })
    }
    function onMediaPaused(): void {
      onUpdate(tab.id, { audible: false })
    }
    function onPageFaviconUpdated(e: Electron.PageFaviconUpdatedEvent): void {
      onUpdate(tab.id, { favicon: e.favicons[0] })
      // Se apunta el icono del sitio para dibujar sus accesos en la pestaña nueva.
      if (!tab.private && e.favicons[0]) window.socialite.recordFavicon(safeCall(() => el!.getURL(), ''), e.favicons[0])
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
    function makeHandle(canGoBack: boolean, canGoForward: boolean): BrowserNavHandle {
      return {
        back: () => el?.goBack(),
        forward: () => el?.goForward(),
        reload: () => el?.reload(),
        stop: () => el?.stop(),
        hardReload: () => el?.reloadIgnoringCache(),
        print: () => void el?.print().catch(() => undefined),
        goTo: (url: string) => {
          const target = resolveTyped(url)
          if (target) el?.loadURL(target).catch(() => undefined)
        },
        focus: () => el?.focus(),
        sleep: () => void sleepRef.current(true),
        canGoBack,
        canGoForward
      }
    }
    function refreshNav(): void {
      registerNav(tab.id, makeHandle(safeCall(() => el!.canGoBack(), false), safeCall(() => el!.canGoForward(), false)))
    }
    function onDomReady(): void {
      // Despertó pero ya no había historial que devolverle.
      if (safeCall(() => el!.getURL(), '').startsWith(WAKE_SRC)) {
        el!.loadURL(wakeUrl.current).catch(() => undefined)
        return
      }
      setReady(true)
      refreshNav()
      onUpdate(tab.id, { wcId: safeCall(() => el!.getWebContentsId(), undefined) })
      // La pestaña pudo silenciarse antes de que la página existiera.
      if (useStore.getState().browserTabs.find((x) => x.id === tab.id)?.muted) safeCall(() => el!.setAudioMuted(true), undefined)
    }
    function onDidNavigate(e: Electron.DidNavigateEvent): void {
      if (e.url.startsWith(WAKE_SRC)) return
      // Al pasar a otro sitio se suelta el icono del anterior (llegará el nuevo, si tiene).
      const before = useStore.getState().browserTabs.find((x) => x.id === tab.id)?.url ?? ''
      onUpdate(tab.id, { url: e.url, audible: false, ...(hostOf(before) !== hostOf(e.url) ? { favicon: undefined } : {}) })
      if (skipVisit.current) skipVisit.current = false
      else if (!tab.private) window.socialite.recordVisit(profileId, e.url, safeCall(() => el!.getTitle(), ''))
      refreshNav()
    }
    function onDidNavigateInPage(e: Electron.DidNavigateInPageEvent): void {
      onUpdate(tab.id, { url: e.url })
      if (!tab.private && e.isMainFrame) window.socialite.recordVisit(profileId, e.url, safeCall(() => el!.getTitle(), ''))
      refreshNav()
    }
    function onIpcMessage(e: Electron.IpcMessageEvent): void {
      if (e.channel === 'socialite:nav') {
        navigateHistory(e.args?.[0] === 'forward' ? 'forward' : 'back')
      }
      if (e.channel === 'socialite:open-link') {
        useStore.getState().openNewBrowserTab(e.args?.[0] as string, { private: tab.private, profileId })
      }
    }

    el.addEventListener('ipc-message', onIpcMessage)
    el.addEventListener('did-start-navigation', onDidStartNavigation)
    el.addEventListener('did-fail-load', onDidFailLoad)
    el.addEventListener('render-process-gone', onRenderProcessGone)
    el.addEventListener('did-stop-loading', onDidStopLoading)
    el.addEventListener('page-title-updated', onPageTitleUpdated)
    el.addEventListener('page-favicon-updated', onPageFaviconUpdated)
    el.addEventListener('media-started-playing', onMediaStarted)
    el.addEventListener('media-paused', onMediaPaused)
    el.addEventListener('dom-ready', onDomReady)
    el.addEventListener('did-navigate', onDidNavigate)
    el.addEventListener('did-navigate-in-page', onDidNavigateInPage)

    // Registro inicial "a ciegas" (sin canGoBack/canGoForward reales, se corrigen en
    // cuanto llegue el primer dom-ready) para que los botones existan desde ya.
    registerNav(tab.id, makeHandle(false, false))

    return () => {
      el.removeEventListener('ipc-message', onIpcMessage)
      el.removeEventListener('did-start-navigation', onDidStartNavigation)
      el.removeEventListener('did-fail-load', onDidFailLoad)
      el.removeEventListener('render-process-gone', onRenderProcessGone)
      el.removeEventListener('did-stop-loading', onDidStopLoading)
      el.removeEventListener('page-title-updated', onPageTitleUpdated)
      el.removeEventListener('page-favicon-updated', onPageFaviconUpdated)
      el.removeEventListener('media-started-playing', onMediaStarted)
      el.removeEventListener('media-paused', onMediaPaused)
      el.removeEventListener('dom-ready', onDomReady)
      el.removeEventListener('did-navigate', onDidNavigate)
      el.removeEventListener('did-navigate-in-page', onDidNavigateInPage)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [partition, gone])

  useEffect(() => {
    try {
      webviewRef.current?.setAudioMuted(!!tab.muted)
    } catch {
      /* aún sin cargar: se aplica en dom-ready */
    }
  }, [tab.muted])

  const blank = !tab.url || tab.url === 'about:blank'

  return (
    <div className={ready && !blank ? 'browser-page loaded' : 'browser-page'} style={{ display: visible ? 'block' : 'none' }}>
      {partition && !gone && (
        <webview
          ref={webviewRef}
          src={initialSrc.current}
          partition={partition}
          preload={preloadUrl}
          {...ALLOW_POPUPS}
          style={{ width: '100%', height: '100%', display: 'flex' }}
        />
      )}
      {tab.error && (
        <PageError
          error={tab.error}
          onRetry={() => {
            const failed = tab.error
            if (!failed) return
            if (failed.kind === 'crashed') return revive(failed.url)
            onUpdate(tab.id, { error: undefined, loading: true })
            webviewRef.current?.loadURL(failed.url).catch(() => undefined)
          }}
          onSearch={(text) => {
            const { searchEngine, customSearchUrl } = useStore.getState().state.settings
            webviewRef.current?.loadURL(searchUrl(text, { searchEngine, customSearchUrl })).catch(() => undefined)
          }}
        />
      )}
      {blank && (
        <NewTabPage
          profileId={profileId}
          isPrivate={!!tab.private}
          visible={visible}
          onOpen={(url) => webviewRef.current?.loadURL(url).catch(() => undefined)}
        />
      )}
    </div>
  )
}

export default memo(BrowserWebview)
