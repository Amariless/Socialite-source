import { useState } from 'react'
import { normalizeSiteUrl } from '../../shared/browser'
import { useT } from '../lib/i18n'
import { useEscapeClose } from '../hooks/useEscapeClose'
import { useFocusTrap } from '../hooks/useFocusTrap'

// Ventana con nombre y dirección: para editar un marcador y para añadir o editar un acceso
// de la pestaña nueva. La dirección puede escribirse sin "https://".
export default function SiteDialog({
  title,
  initialName = '',
  initialUrl = '',
  onSave,
  onClose
}: {
  title: string
  initialName?: string
  initialUrl?: string
  onSave: (name: string, url: string) => void
  onClose: () => void
}): JSX.Element {
  const t = useT()
  useEscapeClose(onClose)
  const trapRef = useFocusTrap<HTMLDivElement>()
  const [name, setName] = useState(initialName)
  const [url, setUrl] = useState(initialUrl)
  const resolved = normalizeSiteUrl(url)
  const valid = resolved !== null

  function save(): void {
    if (!resolved) return
    onSave(name.trim() || resolved, resolved)
    onClose()
  }

  return (
    <div className="modal-overlay" style={{ zIndex: 70 }} onMouseDown={onClose}>
      <div ref={trapRef} className="modal-card" style={{ width: 420 }} role="dialog" aria-modal="true" aria-label={title} onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>{title}</h2>
        </div>
        <div className="modal-body">
          <label className="field-label" htmlFor="site-url">
            {t('bm.url')}
          </label>
          <input id="site-url" className="text-input" style={{ width: '100%' }} autoFocus value={url} onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && save()} placeholder="example.com" />
          <label className="field-label" htmlFor="site-name" style={{ marginTop: 12 }}>
            {t('bm.name')}
          </label>
          <input id="site-name" className="text-input" style={{ width: '100%' }} value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && save()} />
        </div>
        <div className="modal-footer">
          <button className="btn btn-secondary" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button className="btn btn-primary" disabled={!valid} onClick={save}>
            {t('common.save')}
          </button>
        </div>
      </div>
    </div>
  )
}
