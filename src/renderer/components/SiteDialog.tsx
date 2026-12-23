import { useState } from 'react'
import { normalizeSiteUrl, hostOf } from '../../shared/browser'
import { useT } from '../lib/i18n'
import { useEscapeClose } from '../hooks/useEscapeClose'
import { useFocusTrap } from '../hooks/useFocusTrap'

// Ventana con nombre y dirección: para editar un marcador y para añadir o editar un acceso
// de la pestaña nueva. La dirección puede escribirse sin "https://".
export default function SiteDialog({
  title,
  initialName = '',
  initialUrl = '',
  hint,
  suggestions,
  suggestionsLabel,
  onSave,
  onClose
}: {
  title: string
  initialName?: string
  initialUrl?: string
  hint?: string
  // Páginas que se rellenan con un clic.
  suggestions?: { title: string; url: string }[]
  suggestionsLabel?: string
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
    // Sin nombre, el del propio sitio (no la dirección entera).
    onSave(name.trim() || hostOf(resolved), resolved)
    onClose()
  }

  return (
    <div className="modal-overlay" style={{ zIndex: 70 }} onMouseDown={onClose}>
      <div ref={trapRef} className="modal-card" style={{ width: 420 }} role="dialog" aria-modal="true" aria-label={title} onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>{title}</h2>
        </div>
        <div className="modal-body">
          {hint && <p className="site-hint">{hint}</p>}
          <label className="field-label" htmlFor="site-url">
            {t('bm.url')}
          </label>
          <input id="site-url" className="text-input" style={{ width: '100%' }} autoFocus value={url} onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && save()} placeholder="example.com" />
          <label className="field-label" htmlFor="site-name" style={{ marginTop: 12 }}>
            {t('bm.name')}
          </label>
          <input id="site-name" className="text-input" style={{ width: '100%' }} value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && save()} />
          {suggestions && suggestions.length > 0 && (
            <>
              <div className="field-label" style={{ marginTop: 16 }}>{suggestionsLabel}</div>
              <div className="site-suggestions">
                {suggestions.map((x) => (
                  <button
                    key={x.url}
                    className={`site-suggestion${resolved === normalizeSiteUrl(x.url) ? ' on' : ''}`}
                    onClick={() => {
                      setUrl(x.url)
                      setName(x.title)
                    }}
                  >
                    {x.title}
                  </button>
                ))}
              </div>
            </>
          )}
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
