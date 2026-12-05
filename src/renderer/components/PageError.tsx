import { RotateCw, Search, TriangleAlert, WifiOff, ShieldAlert } from 'lucide-react'
import type { BrowserTab } from '../state/store'
import { hostOf } from '../../shared/browser'
import { useT } from '../lib/i18n'

// Lo que se ve en una pestaña cuya página no cargó o se cerró sola.
export default function PageError({ error, onRetry, onSearch }: { error: NonNullable<BrowserTab['error']>; onRetry: () => void; onSearch: (text: string) => void }): JSX.Element {
  const t = useT()
  const host = hostOf(error.url) || error.url
  const Icon = error.kind === 'offline' ? WifiOff : error.kind === 'certificate' ? ShieldAlert : TriangleAlert
  // Buscar solo ayuda cuando el problema es la dirección o el sitio.
  const canSearch = host !== '' && (error.kind === 'dns' || error.kind === 'refused' || error.kind === 'generic')
  return (
    <div className="page-error" role="alert">
      <div className="page-error-body">
        <Icon size={28} className="page-error-icon" />
        <h2>{t(`err.${error.kind}.title`, { host })}</h2>
        <p>{t(`err.${error.kind}.desc`, { host })}</p>
        <div className="page-error-actions">
          <button className="btn btn-primary" onClick={onRetry}>
            <RotateCw size={14} /> {t(error.kind === 'crashed' ? 'common.reload' : 'common.retry')}
          </button>
          {canSearch && (
            <button className="btn btn-secondary" onClick={() => onSearch(host)}>
              <Search size={14} /> <span>{t('err.search', { text: host })}</span>
            </button>
          )}
        </div>
        {error.code !== undefined && <small>{t('err.code', { code: error.code })}</small>}
      </div>
    </div>
  )
}
