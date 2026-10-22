import { useEffect, useRef, useState } from 'react'
import { RotateCw, AlertTriangle } from 'lucide-react'
import type { CatalogService, ServiceInstance } from '../../shared/types'
import { useStore } from '../state/store'

interface Props {
  profileId: string
  instance: ServiceInstance
  entry: CatalogService
  preloadUrl: string
  visible: boolean
  onUnread: (count: number) => void
  registerReload: (instanceId: string, reload: () => void) => void
}

export default function ServiceWebview({ profileId, instance, entry, preloadUrl, visible, onUnread, registerReload }: Props): JSX.Element {
  const webviewRef = useRef<Electron.WebviewTag | null>(null)
  const [partition, setPartition] = useState<string | null>(null)
  const [failed, setFailed] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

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

    function onDidStopLoading(): void {
      setLoading(false)
    }
    function onDidFailLoad(e: Electron.DidFailLoadEvent): void {
      if (e.errorCode === -3) return // ERR_ABORTED, normal en navegaciones canceladas
      setFailed(e.errorDescription || 'No se pudo cargar')
      setLoading(false)
    }
    function onDidStartLoading(): void {
      setLoading(true)
      setFailed(null)
      // Nota: antes había aquí un "watchdog" que recargaba sola la página si tardaba
      // más de 14s en cargar. Lo quitamos: interrumpir a mitad de una sesión que está
      // restaurando su estado (WhatsApp, sobre todo, si tiene mucho historial) podía
      // hacer que la app la tratara como una desconexión anómala y pidiera re-vincular
      // con el código QR — el remedio era peor que el problema que intentaba arreglar.
    }
    function onIpcMessage(e: Electron.IpcMessageEvent): void {
      if (e.channel === 'socialite:unread') {
        onUnread((e.args?.[0] as number) ?? 0)
      }
      if (e.channel === 'socialite:open-link') {
        useStore.getState().openNewBrowserTab(e.args?.[0] as string)
      }
    }

    el.addEventListener('did-stop-loading', onDidStopLoading)
    el.addEventListener('did-fail-load', onDidFailLoad as any)
    el.addEventListener('did-start-loading', onDidStartLoading)
    el.addEventListener('ipc-message', onIpcMessage as any)

    registerReload(instance.instanceId, () => el.reload())

    const unsubscribeCleared = window.socialite.onServiceDataCleared((clearedId, homeUrl) => {
      if (clearedId !== instance.instanceId) return
      setFailed(null)
      el.loadURL(homeUrl)
    })

    return () => {
      el.removeEventListener('did-stop-loading', onDidStopLoading)
      el.removeEventListener('did-fail-load', onDidFailLoad as any)
      el.removeEventListener('did-start-loading', onDidStartLoading)
      el.removeEventListener('ipc-message', onIpcMessage as any)
      unsubscribeCleared()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [partition])

  if (!partition) return <></>

  return (
    <div style={{ position: 'absolute', inset: 0, display: visible ? 'block' : 'none' }}>
      <webview
        ref={webviewRef}
        src={entry.url}
        partition={partition}
        preload={preloadUrl}
        allowpopups
        webpreferences="contextIsolation=yes,nodeIntegration=no"
        style={{ width: '100%', height: '100%', display: 'flex' }}
      />
      {loading && !failed && (
        <div className="empty-state" style={{ position: 'absolute', inset: 0, background: 'var(--bg-app)' }}>
          <div style={{ width: 28, height: 28, borderRadius: '50%', border: '3px solid var(--border-strong)', borderTopColor: 'var(--accent)', animation: 'spin 0.8s linear infinite' }} />
          <style>{'@keyframes spin { to { transform: rotate(360deg) } }'}</style>
        </div>
      )}
      {failed && (
        <div className="empty-state" style={{ position: 'absolute', inset: 0, background: 'var(--bg-app)' }}>
          <AlertTriangle size={30} color="var(--warning)" />
          <h2>No se pudo cargar {entry.name}</h2>
          <p>{failed}. Comprueba tu conexión a internet.</p>
          <button className="btn btn-secondary" onClick={() => webviewRef.current?.reload()}>
            <RotateCw size={14} /> Reintentar
          </button>
        </div>
      )}
    </div>
  )
}
