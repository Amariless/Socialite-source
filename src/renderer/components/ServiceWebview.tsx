import { memo, useEffect, useRef, useState } from 'react'
import { RotateCw, AlertTriangle } from 'lucide-react'
import type { CatalogService, ServiceInstance } from '../../shared/types'
import { ALLOW_POPUPS, navigateHistory } from '../lib/webview'
import { retryDelayMs } from '../../shared/browser'
import { useStore } from '../state/store'
import { useT, tr } from '../lib/i18n'

interface Props {
  profileId: string
  instance: ServiceInstance
  entry: CatalogService
  preloadUrl: string
  visible: boolean
  onUnread: (instanceId: string, count: number) => void
  registerReload: (instanceId: string, reload: () => void) => void
}

function ServiceWebview({ profileId, instance, entry, preloadUrl, visible, onUnread, registerReload }: Props): JSX.Element {
  const webviewRef = useRef<Electron.WebviewTag | null>(null)
  const t = useT()
  const [partition, setPartition] = useState<string | null>(null)
  const [failed, setFailed] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  // Un <webview> cuyo proceso se cayó no se puede volver a usar: recargarlo cierra la
  // aplicación entera (Electron 33). Se quita y, al volver a intentarlo, nace otro.
  const [crashed, setCrashed] = useState(false)
  const crashCount = useRef(0)
  const retryTimer = useRef<number>()
  const retryCount = useRef(0)
  // Código del último fallo de conexión pendiente de reintento (0: ninguno).
  const retryCode = useRef(0)
  const gaveUp = crashed && crashCount.current >= 3

  function revive(): void {
    setFailed(null)
    setLoading(true)
    setCrashed(false)
  }

  // Se recupera sola hasta 3 veces; si sigue cayéndose se muestra el botón.
  useEffect(() => {
    if (!crashed) return
    const manual = (): void => {
      crashCount.current = 0
      revive()
    }
    registerReload(instance.instanceId, manual)
    const unsubscribe = window.socialite.onServiceDataCleared((clearedId) => {
      if (clearedId === instance.instanceId) manual()
    })
    const timer =
      crashCount.current < 3
        ? setTimeout(() => {
            crashCount.current += 1
            revive()
          }, 1500)
        : undefined
    return () => {
      clearTimeout(timer)
      unsubscribe()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [crashed])

  useEffect(() => {
    let cancelled = false
    window.socialite.registerPartition(profileId, instance.instanceId).then((p) => {
      if (!cancelled) setPartition(p)
    })
    return () => {
      cancelled = true
    }
  }, [profileId, instance.instanceId])

  useEffect(() => {
    const el = webviewRef.current
    if (!el) return

    function retry(): void {
      window.clearTimeout(retryTimer.current)
      retryCode.current = 0
      setFailed(null)
      setLoading(true)
      el?.reload()
    }
    // Al volver la conexión no hace falta esperar al siguiente intento.
    function onOnline(): void {
      if (retryCode.current) retry()
    }
    function onDidStopLoading(): void {
      setLoading(false)
      if (!retryCode.current) retryCount.current = 0
    }
    function onDidFailLoad(e: Electron.DidFailLoadEvent): void {
      if (e.errorCode === -3) return // ERR_ABORTED, normal en navegaciones canceladas
      // Un marco interno que falla (un anuncio bloqueado, p.ej.) no es un fallo de la red.
      if (!e.isMainFrame) return
      setFailed(e.errorDescription || tr('service.loadFailed'))
      setLoading(false)
      // Sin esto, una red que se cargó sin conexión se quedaba muda hasta pulsar «Reintentar».
      const delay = retryDelayMs(e.errorCode, retryCount.current)
      if (delay === null) return
      retryCount.current += 1
      retryCode.current = e.errorCode
      window.clearTimeout(retryTimer.current)
      retryTimer.current = window.setTimeout(retry, delay)
    }
    function onRenderProcessGone(e: Event): void {
      const reason = (e as unknown as { reason?: string }).reason
      if (reason === 'clean-exit') return
      setFailed(null)
      setCrashed(true)
    }
    // La pantalla de carga solo tapa la red la primera vez (o al reintentar): volver a
    // taparla con cada carga interna la hacía parpadear mientras la usabas.
    function onDidStartNavigation(e: Electron.DidStartNavigationEvent): void {
      if (e.isMainFrame && !e.isInPlace) {
        setFailed(null)
        window.clearTimeout(retryTimer.current)
        retryCode.current = 0
      }
      // Nota: antes había aquí un "watchdog" que recargaba sola la página si tardaba
      // más de 14s en cargar. Lo quitamos: interrumpir a mitad de una sesión que está
      // restaurando su estado (WhatsApp, sobre todo, si tiene mucho historial) podía
      // hacer que la app la tratara como una desconexión anómala y pidiera re-vincular
      // con el código QR — el remedio era peor que el problema que intentaba arreglar.
    }
    function onIpcMessage(e: Electron.IpcMessageEvent): void {
      if (e.channel === 'socialite:unread') {
        onUnread(instance.instanceId, (e.args?.[0] as number) ?? 0)
      }
      if (e.channel === 'socialite:nav') {
        navigateHistory(e.args?.[0] === 'forward' ? 'forward' : 'back')
      }
      if (e.channel === 'socialite:open-link') {
        useStore.getState().openNewBrowserTab(e.args?.[0] as string, { profileId })
      }
    }

    el.addEventListener('did-stop-loading', onDidStopLoading)
    el.addEventListener('did-fail-load', onDidFailLoad)
    el.addEventListener('did-start-navigation', onDidStartNavigation)
    el.addEventListener('render-process-gone', onRenderProcessGone)
    el.addEventListener('ipc-message', onIpcMessage)
    window.addEventListener('online', onOnline)

    registerReload(instance.instanceId, () => el.reload())

    const unsubscribeCleared = window.socialite.onServiceDataCleared((clearedId, homeUrl) => {
      if (clearedId !== instance.instanceId) return
      setFailed(null)
      el.loadURL(homeUrl)
    })

    return () => {
      el.removeEventListener('did-stop-loading', onDidStopLoading)
      el.removeEventListener('did-fail-load', onDidFailLoad)
      el.removeEventListener('did-start-navigation', onDidStartNavigation)
      el.removeEventListener('render-process-gone', onRenderProcessGone)
      el.removeEventListener('ipc-message', onIpcMessage)
      window.removeEventListener('online', onOnline)
      window.clearTimeout(retryTimer.current)
      unsubscribeCleared()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [partition, crashed])

  return (
    // Una web sin color de fondo propio se ve sobre blanco, como en cualquier navegador (si no,
    // su texto negro caería sobre el fondo oscuro de la interfaz).
    <div style={{ position: 'absolute', inset: 0, display: visible ? 'block' : 'none', background: loading ? undefined : '#fff' }}>
      {partition && !crashed && (
        <webview
          ref={webviewRef}
          data-instance={instance.instanceId}
          src={entry.url}
          partition={partition}
          preload={preloadUrl}
          {...ALLOW_POPUPS}
          webpreferences="contextIsolation=yes,nodeIntegration=no"
          style={{ width: '100%', height: '100%', display: 'flex' }}
        />
      )}
      {(loading || crashed) && !failed && !gaveUp && (
        <div className="empty-state" role="status" aria-label={t('service.loading', { name: entry.name })} style={{ position: 'absolute', inset: 0, background: 'var(--bg-app)' }}>
          <div className="page-spinner" />
        </div>
      )}
      {gaveUp && (
        <div className="empty-state" style={{ position: 'absolute', inset: 0, background: 'var(--bg-app)' }} role="alert">
          <AlertTriangle size={30} color="var(--warning)" />
          <h2>{t('service.crashedTitle', { name: entry.name })}</h2>
          <p>{t('service.crashedDesc')}</p>
          <button
            className="btn btn-secondary"
            onClick={() => {
              crashCount.current = 0
              revive()
            }}
          >
            <RotateCw size={14} /> {t('common.reload')}
          </button>
        </div>
      )}
      {failed && (
        <div className="empty-state" style={{ position: 'absolute', inset: 0, background: 'var(--bg-app)' }}>
          <AlertTriangle size={30} color="var(--warning)" />
          <h2>{t('service.failTitle', { name: entry.name })}</h2>
          <p>{t('service.failDesc', { reason: failed })}</p>
          <button
            className="btn btn-secondary"
            onClick={() => {
              setFailed(null)
              setLoading(true)
              webviewRef.current?.reload()
            }}
          >
            <RotateCw size={14} /> {t('common.retry')}
          </button>
        </div>
      )}
    </div>
  )
}

export default memo(ServiceWebview)
