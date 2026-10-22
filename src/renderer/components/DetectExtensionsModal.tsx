import { useEffect, useState } from 'react'
import { X, Download, Check } from 'lucide-react'
import type { DetectedExtension } from '../../shared/types'
import { useEscapeClose } from '../hooks/useEscapeClose'

export default function DetectExtensionsModal({ onClose, onImported }: { onClose: () => void; onImported: () => void }): JSX.Element {
  useEscapeClose(onClose)
  const [loading, setLoading] = useState(true)
  const [items, setItems] = useState<DetectedExtension[]>([])
  const [importing, setImporting] = useState<Set<string>>(new Set())

  useEffect(() => {
    window.socialite.scanExtensions().then((res) => {
      setItems(res)
      setLoading(false)
    })
  }, [])

  async function importOne(ext: DetectedExtension): Promise<void> {
    setImporting((prev) => new Set(prev).add(ext.id))
    await window.socialite.addDetectedExtension(ext)
    setItems((prev) => prev.map((i) => (i.id === ext.id ? { ...i, alreadyAdded: true } : i)))
    onImported()
  }

  const grouped = items.reduce<Record<string, DetectedExtension[]>>((acc, item) => {
    ;(acc[item.sourceBrowser] ??= []).push(item)
    return acc
  }, {})

  return (
    <div className="modal-overlay" onMouseDown={onClose}>
      <div className="modal-card" style={{ width: 560 }} role="dialog" aria-modal="true" aria-labelledby="detect-ext-title" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2 id="detect-ext-title">Extensiones detectadas</h2>
          <button className="toolbar-icon-btn" style={{ marginLeft: 'auto' }} onClick={onClose} aria-label="Cerrar">
            <X size={16} />
          </button>
        </div>
        <div className="modal-body">
          {loading && <p className="section-desc">Buscando extensiones instaladas en Chrome, Edge, Brave y Firefox…</p>}
          {!loading && items.length === 0 && (
            <p className="section-desc">
              No se encontró ninguna extensión instalada en tus navegadores. Puedes cargar una manualmente desde el botón "Cargar extensión" de la pantalla anterior.
            </p>
          )}
          {Object.entries(grouped).map(([browser, exts]) => (
            <div key={browser} style={{ marginBottom: 18 }}>
              <div className="catalog-category">{browser}</div>
              {exts.map((ext) => (
                <div className="ext-row" key={ext.id}>
                  {ext.iconPath ? (
                    <img className="ext-icon" src={ext.iconPath} alt="" />
                  ) : (
                    <div className="ext-icon" />
                  )}
                  <div className="ext-meta">
                    <div className="ext-name">{ext.name}</div>
                    <div className="ext-sub">v{ext.version}</div>
                  </div>
                  {ext.sourceBrowser === 'Firefox' && <span className="pill firefox">experimental</span>}
                  {ext.alreadyAdded ? (
                    <span className="btn btn-ghost" style={{ color: 'var(--success)' }}>
                      <Check size={14} /> Añadida
                    </span>
                  ) : (
                    <button className="btn btn-secondary" disabled={importing.has(ext.id)} onClick={() => importOne(ext)}>
                      <Download size={14} /> Importar
                    </button>
                  )}
                </div>
              ))}
            </div>
          ))}
        </div>
        <div className="modal-footer">
          <button className="btn btn-primary" onClick={onClose}>
            Listo
          </button>
        </div>
      </div>
    </div>
  )
}
