import { useEffect, useMemo, useState } from 'react'
import { useStore } from '../state/store'
import { getCatalogEntry } from '../../shared/catalog'
import ServiceIcon from './ServiceIcon'
import { useT, profileLabel } from '../lib/i18n'

interface Result {
  profileId: string
  instanceId: string
  label: string
  profileLabel: string
}

export default function CommandPalette({ onClose }: { onClose: () => void }): JSX.Element {
  const t = useT()
  const state = useStore((s) => s.state)
  const setActiveInstance = useStore((s) => s.setActiveInstance)
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState(0)

  const results: Result[] = useMemo(() => {
    const q = query.trim().toLowerCase()
    const all: Result[] = []
    for (const p of state.profiles) {
      for (const s of p.services) {
        const entry = getCatalogEntry(s.catalogId)
        if (!entry) continue
        const label = s.customName || entry.name
        if (!q || label.toLowerCase().includes(q) || profileLabel(p, t).toLowerCase().includes(q)) {
          all.push({ profileId: p.id, instanceId: s.instanceId, label, profileLabel: profileLabel(p, t) })
        }
      }
    }
    return all.slice(0, 20)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, state.profiles, t])

  useEffect(() => setSelected(0), [query])

  async function pick(r: Result): Promise<void> {
    if (r.profileId !== state.settings.activeProfileId) {
      await window.socialite.setActiveProfile(r.profileId)
    }
    setActiveInstance(r.instanceId)
    onClose()
  }

  function onKeyDown(e: React.KeyboardEvent): void {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setSelected((s) => Math.min(s + 1, results.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setSelected((s) => Math.max(s - 1, 0))
    } else if (e.key === 'Enter' && results[selected]) {
      pick(results[selected])
    } else if (e.key === 'Escape') {
      onClose()
    }
  }

  return (
    <div className="modal-overlay" style={{ alignItems: 'flex-start', paddingTop: '14vh' }} onMouseDown={onClose}>
      <div className="command-palette" role="dialog" aria-modal="true" aria-label={t('cmd.label')} onMouseDown={(e) => e.stopPropagation()}>
        <input
          autoFocus
          className="command-input"
          aria-label={t('cmd.label')}
          role="combobox"
          aria-expanded="true"
          aria-controls="command-listbox"
          aria-activedescendant={results[selected] ? `command-opt-${results[selected].instanceId}` : undefined}
          placeholder={t('cmd.placeholder')}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onKeyDown}
        />
        <div className="command-results" id="command-listbox" role="listbox" aria-label={t('cmd.results')}>
          {results.map((r, i) => {
            const instance = state.profiles.find((p) => p.id === r.profileId)?.services.find((s) => s.instanceId === r.instanceId)
            const entry = instance ? getCatalogEntry(instance.catalogId) : null
            return (
              <button key={r.instanceId} id={`command-opt-${r.instanceId}`} role="option" aria-selected={i === selected} tabIndex={-1} className={`command-item${i === selected ? ' selected' : ''}`} onClick={() => pick(r)} onMouseEnter={() => setSelected(i)}>
                {entry && <ServiceIcon service={entry} size={20} radius={6} />}
                {r.label}
                <small>{r.profileLabel}</small>
              </button>
            )
          })}
          {results.length === 0 && <div style={{ padding: 16, color: 'var(--text-tertiary)', fontSize: 13 }}>{t('cmd.none')}</div>}
        </div>
      </div>
    </div>
  )
}
