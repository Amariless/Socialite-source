import { FolderOpen, X, File, Trash2, ExternalLink } from 'lucide-react'
import { useStore } from '../state/store'
import { isRunnableFile, type DownloadItem } from '../../shared/browser'
import { formatBytes } from '../lib/format'
import { useLang, useT } from '../lib/i18n'
import { useEscapeClose } from '../hooks/useEscapeClose'

// Lista de descargas de la sesión, desplegada bajo la barra de dirección.
export default function DownloadsPanel({ onClose }: { onClose: () => void }): JSX.Element {
  const t = useT()
  const lang = useLang()
  useEscapeClose(onClose)
  const downloads = useStore((s) => s.downloads)
  const finished = downloads.some((d) => d.state !== 'progressing')

  function status(d: DownloadItem): string {
    if (d.state === 'cancelled') return t('dl.cancelled')
    if (d.state === 'interrupted') return t('dl.failed')
    if (d.total > 0) return d.state === 'completed' ? formatBytes(d.total, lang) : t('dl.progress', { received: formatBytes(d.received, lang), total: formatBytes(d.total, lang) })
    return formatBytes(d.received, lang)
  }

  return (
    <>
      <div className="context-menu-backdrop" onMouseDown={onClose} />
      <div className="downloads-panel" role="dialog" aria-label={t('dl.title')}>
        <div className="downloads-head">
          <strong>{t('dl.title')}</strong>
          {finished && (
            <button className="downloads-clear" onClick={() => void window.socialite.clearDownloads().then(() => useStore.getState().toast(t('toast.downloadsCleared'), 'success'))}>
              <Trash2 size={13} /> {t('dl.clear')}
            </button>
          )}
        </div>
        {downloads.length === 0 && <div className="downloads-empty">{t('dl.empty')}</div>}
        <div className="downloads-list">
          {downloads.map((d) => {
            const pct = d.total > 0 ? Math.min(100, Math.round((d.received / d.total) * 100)) : 0
            const done = d.state === 'completed'
            return (
              <div key={d.id} className="download-row">
                <File size={18} className="download-icon" />
                <div className="download-info">
                  <div className="download-name" title={d.name}>
                    {d.name}
                  </div>
                  {d.state === 'progressing' && (
                    <div className="download-bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
                      <div style={{ width: d.total > 0 ? `${pct}%` : '40%' }} className={d.total > 0 ? '' : 'indeterminate'} />
                    </div>
                  )}
                  <div className={`download-status${d.state === 'cancelled' || d.state === 'interrupted' ? ' bad' : ''}`}>{status(d)}</div>
                </div>
                {done && !isRunnableFile(d.name) && (
                  <button className="toolbar-icon-btn" title={t('dl.open')} aria-label={t('dl.open')} onClick={() => void window.socialite.openDownload(d.id)}>
                    <ExternalLink size={14} />
                  </button>
                )}
                {(done || d.path) && (
                  <button className="toolbar-icon-btn" title={t('dl.show')} aria-label={t('dl.show')} onClick={() => void window.socialite.showDownload(d.id)}>
                    <FolderOpen size={14} />
                  </button>
                )}
                {d.state === 'progressing' ? (
                  <button className="toolbar-icon-btn" title={t('dl.cancel')} aria-label={t('dl.cancel')} onClick={() => void window.socialite.cancelDownload(d.id)}>
                    <X size={14} />
                  </button>
                ) : (
                  <button className="toolbar-icon-btn" title={t('dl.remove')} aria-label={t('dl.remove')} onClick={() => void window.socialite.removeDownload(d.id)}>
                    <X size={14} />
                  </button>
                )}
              </div>
            )
          })}
        </div>
      </div>
    </>
  )
}
