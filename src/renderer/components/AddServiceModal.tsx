import { useMemo, useState } from 'react'
import { X, Check } from 'lucide-react'
import { useStore, useActiveProfile } from '../state/store'
import { CATEGORIES } from '../../shared/catalog'
import ServiceIcon from './ServiceIcon'

export default function AddServiceModal({ onClose }: { onClose: () => void }): JSX.Element {
  const catalog = useStore((s) => s.catalog)
  const profile = useActiveProfile()
  const [query, setQuery] = useState('')
  const [addedNow, setAddedNow] = useState<Set<string>>(new Set())

  const addedCatalogIds = useMemo(() => new Set((profile?.services ?? []).map((s) => s.catalogId)), [profile])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return catalog.filter((c) => !q || c.name.toLowerCase().includes(q) || c.category.toLowerCase().includes(q))
  }, [catalog, query])

  async function add(catalogId: string): Promise<void> {
    if (!profile) return
    await window.socialite.addService(profile.id, catalogId)
    setAddedNow((prev) => new Set(prev).add(catalogId))
  }

  return (
    <div className="modal-overlay" onMouseDown={onClose}>
      <div className="modal-card" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>Añadir red social a "{profile?.name}"</h2>
          <button className="toolbar-icon-btn" style={{ marginLeft: 'auto' }} onClick={onClose}>
            <X size={16} />
          </button>
        </div>
        <div className="modal-body">
          <div className="catalog-search">
            <input autoFocus placeholder="Buscar (WhatsApp, Gmail, TikTok…)" value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>

          {CATEGORIES.map((category) => {
            const items = filtered.filter((c) => c.category === category)
            if (items.length === 0) return null
            return (
              <div key={category}>
                <div className="catalog-category">{category}</div>
                <div className="catalog-grid">
                  {items.map((entry) => {
                    const already = addedCatalogIds.has(entry.id) || addedNow.has(entry.id)
                    return (
                      <button key={entry.id} className={`catalog-item${already ? ' added' : ''}`} onClick={() => !already && add(entry.id)} disabled={already}>
                        <ServiceIcon service={entry} size={30} radius={9} />
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div className="catalog-item-name">{entry.name}</div>
                          {entry.notes && <div className="catalog-item-notes">{entry.notes}</div>}
                        </div>
                        {already && <Check size={15} color="var(--success)" />}
                      </button>
                    )
                  })}
                </div>
              </div>
            )
          })}
        </div>
        <div className="modal-footer">
          <button className="btn btn-secondary" onClick={onClose}>
            Listo
          </button>
        </div>
      </div>
    </div>
  )
}
