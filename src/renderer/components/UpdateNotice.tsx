import { useEffect, useRef, useState } from 'react'
import { Download, RotateCw } from 'lucide-react'
import { useStore } from '../state/store'
import { useT } from '../lib/i18n'
import type { UpdateStatus } from '../../shared/types'

// Aviso de versión nueva, en una esquina y sin quitar el foco de lo que estés haciendo.
// "Más tarde" lo esconde para esa versión hasta la próxima vez que se abra la app.
export default function UpdateNotice(): JSX.Element | null {
  const t = useT()
  const settingsOpen = useStore((s) => s.settingsOpen)
  const setHeight = useStore((s) => s.setUpdateNoticeHeight)
  const [status, setStatus] = useState<UpdateStatus>({ state: 'idle' })
  const [version, setVersion] = useState('')
  const [current, setCurrent] = useState('')
  const [needsPassword, setNeedsPassword] = useState(false)
  const [dismissed, setDismissed] = useState('')
  // Un error solo se enseña aquí si se pidió actualizar desde el aviso.
  const [asked, setAsked] = useState(false)
  const ref = useRef<HTMLElement>(null)

  useEffect(() => {
    function receive(next: UpdateStatus): void {
      setStatus(next)
      if ('version' in next) setVersion(next.version)
      if (next.state === 'available') setNeedsPassword(next.needsPassword)
    }
    window.socialite.getAppVersion().then(setCurrent)
    window.socialite.getUpdateStatus().then(receive)
    return window.socialite.onUpdateStatus(receive)
  }, [])

  const pending = status.state === 'available' || status.state === 'downloading' || status.state === 'downloaded' || status.state === 'installing'
  const retrying = asked && (status.state === 'checking' || status.state === 'error')
  const visible = !settingsOpen && version !== '' && version !== dismissed && (pending || retrying)

  // Las vistas nativas (Outlook) quedan por encima de la interfaz: se les dice cuánto
  // sitio dejar abajo.
  useEffect(() => {
    const el = ref.current
    if (!visible || !el) return
    const observer = new ResizeObserver(() => setHeight(el.offsetHeight))
    observer.observe(el)
    return () => {
      observer.disconnect()
      setHeight(0)
    }
  }, [visible, setHeight])

  if (!visible) return null

  function apply(): void {
    setAsked(true)
    void window.socialite.applyUpdate()
  }

  let text: string
  if (status.state === 'downloading') text = t('update.downloading', { version, percent: status.percent })
  else if (status.state === 'installing') text = t('update.installing', { version })
  else if (status.state === 'checking') text = t('update.checking')
  else if (status.state === 'error') text = t('update.failed', { message: status.message })
  else if (status.state === 'downloaded') text = status.problem ?? t('update.downloaded', { version })
  else text = t(needsPassword ? 'update.noticeDescPassword' : 'update.noticeDesc', { current })

  const canAct = status.state === 'available' || status.state === 'downloaded' || status.state === 'error'

  return (
    <aside ref={ref} className="update-notice" aria-label={t('update.noticeTitle', { version })}>
      <h2>{t('update.noticeTitle', { version })}</h2>
      <p className={status.state === 'error' ? 'selectable error' : 'selectable'} role="status">
        {text}
      </p>
      {status.state === 'downloading' && <progress max={100} value={status.percent} />}
      {canAct && (
        <div className="update-notice-actions">
          <button className="btn btn-ghost" onClick={() => setDismissed(version)}>
            {t('update.later')}
          </button>
          {status.state === 'downloaded' ? (
            <button className="btn btn-primary" onClick={() => void window.socialite.installUpdate()}>
              <RotateCw size={14} /> {t('update.install')}
            </button>
          ) : (
            <button className="btn btn-primary" onClick={apply}>
              <Download size={14} /> {status.state === 'error' ? t('common.retry') : t('update.now')}
            </button>
          )}
        </div>
      )}
    </aside>
  )
}
