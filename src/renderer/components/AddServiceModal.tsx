import { useMemo, useState } from 'react'
import { X, Check, Plus, Trash2 } from 'lucide-react'
import { useStore, useActiveProfile } from '../state/store'
import { CATEGORIES } from '../../shared/catalog'
import ServiceIcon from './ServiceIcon'
import { useEscapeClose } from '../hooks/useEscapeClose'
import { useFocusTrap } from '../hooks/useFocusTrap'

export default function AddServiceModal({ onClose }: { onClose: () => void }): JSX.Element {
  useEscapeClose(onClose)
  const trapRef = useFocusTrap<HTMLDivElement>()
  const catalog = useStore((s) => s.catalog)
  const customServices = useStore((s) => s.state.customServices)
  const profile = useActiveProfile()
  const confirmAction = useStore((s) => s.confirmAction)
  const [query, setQuery] = useState('')
  const [addedNow, setAddedNow] = useState<Set<string>>(new Set())
  const [customFormOpen, setCustomFormOpen] = useState(false)

  const addedCatalogIds = useMemo(() => new Set((profile?.services ?? []).map((s) => s.catalogId)), [profile])

  // El catálogo oficial se pide una sola vez al arrancar; los sitios personalizados
  // viven en el estado reactivo, así que uno recién creado aparece al toque sin tener
  // que cerrar y reabrir este modal.
  const fullCatalog = useMemo(() => {
    const officialIds = new Set(catalog.map((c) => c.id))
    return [...catalog, ...customServices.filter((c) => !officialIds.has(c.id))]
  }, [catalog, customServices])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return fullCatalog.filter((c) => !q || c.name.toLowerCase().includes(q) || c.category.toLowerCase().includes(q))
  }, [fullCatalog, query])

  async function add(catalogId: string): Promise<void> {
    if (!profile) return
    await window.socialite.addService(profile.id, catalogId)
    setAddedNow((prev) => new Set(prev).add(catalogId))
  }

  async function removeCustom(entry: { id: string; name: string }): Promise<void> {
    const ok = await confirmAction({
      title: `¿Eliminar "${entry.name}"?`,
      message: 'Se quitará de la lista y de todos los perfiles donde lo hayas añadido, junto con su sesión iniciada. Esta acción no se puede deshacer.',
      confirmLabel: 'Eliminar sitio',
      danger: true
    })
    if (!ok) return
    await window.socialite.removeCustomService(entry.id)
    setAddedNow((prev) => {
      const next = new Set(prev)
      next.delete(entry.id)
      return next
    })
  }

  return (
    <div className="modal-overlay" onMouseDown={onClose}>
      <div ref={trapRef} className="modal-card" role="dialog" aria-modal="true" aria-labelledby="add-service-title" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2 id="add-service-title">Añadir red social a "{profile?.name}"</h2>
          <button className="toolbar-icon-btn" style={{ marginLeft: 'auto' }} onClick={onClose} aria-label="Cerrar">
            <X size={16} />
          </button>
        </div>
        <div className="modal-body">
          <div className="catalog-search">
            <input autoFocus placeholder="Buscar (WhatsApp, Telegram, TikTok…)" value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>

          {customFormOpen ? (
            <CustomServiceForm
              onCancel={() => setCustomFormOpen(false)}
              onCreated={async (entry) => {
                setCustomFormOpen(false)
                await add(entry.id)
              }}
            />
          ) : (
            <button className="btn btn-secondary" style={{ marginBottom: 16 }} onClick={() => setCustomFormOpen(true)}>
              <Plus size={14} /> Añadir sitio personalizado
            </button>
          )}

          {CATEGORIES.map((category) => {
            const items = filtered.filter((c) => c.category === category)
            if (items.length === 0) return null
            return (
              <div key={category} className="catalog-section">
                <div className="catalog-category">{category}</div>
                <div className="catalog-grid">
                  {items.map((entry) => {
                    const already = addedCatalogIds.has(entry.id) || addedNow.has(entry.id)
                    const isCustom = entry.id.startsWith('custom-')
                    return (
                      <div key={entry.id} className="catalog-item-wrap">
                        <button className={`catalog-item${already ? ' added' : ''}`} onClick={() => !already && add(entry.id)} disabled={already}>
                          <ServiceIcon service={entry} size={30} radius={9} />
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div className="catalog-item-name">{entry.name}</div>
                            {entry.notes && <div className="catalog-item-notes">{entry.notes}</div>}
                          </div>
                          {already && <Check size={15} color="var(--success)" />}
                        </button>
                        {isCustom && (
                          <button
                            className="catalog-item-delete"
                            title={`Eliminar ${entry.name}`}
                            aria-label={`Eliminar el sitio personalizado ${entry.name}`}
                            onClick={() => removeCustom(entry)}
                          >
                            <Trash2 size={13} />
                          </button>
                        )}
                      </div>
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

function CustomServiceForm({
  onCancel,
  onCreated
}: {
  onCancel: () => void
  onCreated: (entry: { id: string; name: string; url: string }) => void
}): JSX.Element {
  const [name, setName] = useState('')
  const [url, setUrl] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: React.FormEvent): Promise<void> {
    e.preventDefault()
    setError(null)
    setBusy(true)
    try {
      const entry = await window.socialite.addCustomService({ name, url })
      onCreated(entry)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="banner" style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 16 }}>
      <div style={{ display: 'flex', gap: 8 }}>
        <input
          autoFocus
          className="text-input"
          style={{ flex: 1 }}
          placeholder="Nombre (ej. Mi foro favorito)"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <input
          className="text-input"
          style={{ flex: 2 }}
          placeholder="URL (ej. foro.ejemplo.com)"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
        />
      </div>
      {error && <p style={{ color: 'var(--danger)', fontSize: 12.5, margin: 0 }}>{error}</p>}
      <div style={{ display: 'flex', gap: 8 }}>
        <button type="submit" className="btn btn-primary" disabled={!name.trim() || !url.trim() || busy}>
          {busy ? 'Agregando…' : 'Agregar'}
        </button>
        <button type="button" className="btn btn-ghost" onClick={onCancel}>
          Cancelar
        </button>
      </div>
    </form>
  )
}
