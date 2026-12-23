import { useMemo, useState } from 'react'
import { ChevronDown, Trash2 } from 'lucide-react'
import { BROWSER_TAB_INSTANCE_ID, type ExtensionScope, type ExtensionScopeMode, type InstalledExtension } from '../../shared/types'
import { getCatalogEntry } from '../../shared/catalog'
import { useStore } from '../state/store'
import { useT } from '../lib/i18n'
import Switch from './Switch'

// Una extensión con su interruptor y, desplegable, dónde se usa: en todas las redes, solo
// en algunas o en todas menos algunas. Lo comparten el panel de la barra y Ajustes.
export default function ExtensionItem({ ext, onChanged, onRemove }: { ext: InstalledExtension; onChanged?: () => void; onRemove?: () => void }): JSX.Element {
  const t = useT()
  const [open, setOpen] = useState(false)
  const scope: ExtensionScope = ext.scope ?? { mode: 'all', services: [] }

  async function save(next: ExtensionScope): Promise<void> {
    await window.socialite.setExtensionScope(ext.id, next)
    onChanged?.()
  }

  const summary =
    scope.mode === 'all'
      ? t('ext.scope.all')
      : scope.mode === 'only'
        ? t('ext.scope.onlyN', { n: scope.services.length })
        : t('ext.scope.exceptN', { n: scope.services.length })

  return (
    <div className="ext-item">
      <div className="ext-row">
        {ext.iconPath ? <img className="ext-icon" src={ext.iconPath} alt="" /> : <div className="ext-icon" />}
        <div className="ext-meta">
          <div className="ext-name">{ext.name}</div>
          <div className="ext-sub">
            v{ext.version} {ext.sourceBrowser ? `· ${ext.sourceBrowser}` : ''}
          </div>
        </div>
        {ext.sourceBrowser === 'Firefox' && <span className="pill firefox">{t('common.experimental')}</span>}
        <button className="ext-scope-btn" aria-expanded={open} onClick={() => setOpen(!open)} title={t('ext.scope.where')}>
          {summary}
          <ChevronDown size={13} className={open ? 'flip' : ''} />
        </button>
        <Switch
          on={ext.enabled}
          label={ext.name}
          onChange={async (v) => {
            await window.socialite.toggleExtension(ext.id, v)
            useStore.getState().toast(t(v ? 'toast.extensionOn' : 'toast.extensionOff', { name: ext.name }), 'info')
            onChanged?.()
          }}
        />
        {onRemove && (
          <button className="toolbar-icon-btn" title={t('set.ext.remove')} aria-label={t('set.ext.removeAria', { name: ext.name })} onClick={onRemove}>
            <Trash2 size={14} />
          </button>
        )}
      </div>
      {open && <ScopeEditor scope={scope} onChange={save} />}
    </div>
  )
}

function ScopeEditor({ scope, onChange }: { scope: ExtensionScope; onChange: (s: ExtensionScope) => void }): JSX.Element {
  const t = useT()
  const profiles = useStore((s) => s.state.profiles)
  // Las redes que de verdad se usan (una por tipo, aunque esté en varios perfiles) y el navegador.
  const choices = useMemo(() => {
    const ids = new Set<string>()
    for (const p of profiles) for (const s of p.services) ids.add(s.catalogId)
    const list = [...ids].map((id) => ({ id, name: getCatalogEntry(id)?.name ?? id })).sort((a, b) => a.name.localeCompare(b.name))
    return [{ id: BROWSER_TAB_INSTANCE_ID, name: t('ext.scope.browser') }, ...list]
  }, [profiles, t])

  const modes: { id: ExtensionScopeMode; label: string }[] = [
    { id: 'all', label: t('ext.scope.all') },
    { id: 'only', label: t('ext.scope.only') },
    { id: 'except', label: t('ext.scope.except') }
  ]

  function toggle(id: string): void {
    const has = scope.services.includes(id)
    onChange({ ...scope, services: has ? scope.services.filter((x) => x !== id) : [...scope.services, id] })
  }

  return (
    <div className="ext-scope">
      <div className="ext-scope-modes" role="radiogroup" aria-label={t('ext.scope.where')}>
        {modes.map((m) => (
          <button key={m.id} role="radio" aria-checked={scope.mode === m.id} className={`ext-scope-mode${scope.mode === m.id ? ' on' : ''}`} onClick={() => onChange({ ...scope, mode: m.id })}>
            {m.label}
          </button>
        ))}
      </div>
      {scope.mode !== 'all' && (
        <div className="ext-scope-list">
          {choices.map((c) => (
            <label key={c.id} className="ext-scope-item">
              <input type="checkbox" checked={scope.services.includes(c.id)} onChange={() => toggle(c.id)} />
              <span>{c.name}</span>
            </label>
          ))}
        </div>
      )}
      <p className="ext-scope-hint">{t('ext.scope.reload')}</p>
    </div>
  )
}
