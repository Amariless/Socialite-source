import { useEffect, useState } from 'react'
import { X, Globe, Trash2 } from 'lucide-react'
import { useStore } from '../state/store'
import { hostOf, type HistoryEntry } from '../../shared/browser'
import { browserProfileId } from '../lib/browser'
import { useLang, useT } from '../lib/i18n'
import { useEscapeClose } from '../hooks/useEscapeClose'
import { useFocusTrap } from '../hooks/useFocusTrap'
import ContextMenu from './ContextMenu'

const HOUR = 3_600_000

export default function HistoryModal({ onClose }: { onClose: () => void }): JSX.Element {
  const t = useT()
  const lang = useLang()
  useEscapeClose(onClose)
  const trapRef = useFocusTrap<HTMLDivElement>()
  const openNewBrowserTab = useStore((s) => s.openNewBrowserTab)
  const confirmAction = useStore((s) => s.confirmAction)
  const saveHistory = useStore((s) => s.state.settings.saveHistory)
  const [profileId] = useState(browserProfileId)
  const [query, setQuery] = useState('')
  const [entries, setEntries] = useState<HistoryEntry[]>([])
  const [loaded, setLoaded] = useState(false)
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null)

  function reload(): void {
    window.socialite.getHistory(profileId, query.trim(), 400).then((list) => {
      setEntries(list)
      setLoaded(true)
    })
  }
  useEffect(() => {
    const timer = setTimeout(reload, query ? 150 : 0)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, profileId])

  async function remove(id: string): Promise<void> {
    setEntries((list) => list.filter((e) => e.id !== id))
    await window.socialite.deleteHistory([id])
  }

  async function clear(since: number, label: string): Promise<void> {
    const ok = await confirmAction({ title: t('hist.clear'), message: t('hist.clear.confirm', { range: label }), confirmLabel: t('hist.clear.action'), danger: true })
    if (!ok) return
    await window.socialite.clearHistory(profileId, since)
    reload()
  }

  const now = Date.now()
  const startOfToday = new Date().setHours(0, 0, 0, 0)
  const dayLabel = (ts: number): string => {
    if (ts >= startOfToday) return t('hist.today')
    if (ts >= startOfToday - 86_400_000) return t('hist.yesterday')
    return new Date(ts).toLocaleDateString(lang, { weekday: 'long', day: 'numeric', month: 'long' })
  }
  const groups: { label: string; items: HistoryEntry[] }[] = []
  for (const e of entries) {
    const label = dayLabel(e.lastVisit)
    const last = groups[groups.length - 1]
    if (last && last.label === label) last.items.push(e)
    else groups.push({ label, items: [e] })
  }

  return (
    <div className="modal-overlay" onMouseDown={onClose}>
      <div ref={trapRef} className="modal-card list-modal" role="dialog" aria-modal="true" aria-labelledby="hist-heading" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2 id="hist-heading">{t('hist.title')}</h2>
          <div style={{ marginLeft: 'auto', display: 'flex', gap: 4, alignItems: 'center' }}>
            <button
              className="btn btn-secondary"
              onClick={(e) => {
                const r = e.currentTarget.getBoundingClientRect()
                setMenu({ x: r.right - 220, y: r.bottom + 4 })
              }}
            >
              {t('hist.clear')}…
            </button>
            <button className="toolbar-icon-btn" onClick={onClose} aria-label={t('common.close')}>
              <X size={16} />
            </button>
          </div>
        </div>
        <div className="list-modal-search">
          <input className="text-input" autoFocus aria-label={t('hist.search')} placeholder={t('hist.search')} value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        {!saveHistory && <div className="list-modal-note block">{t('hist.off')}</div>}
        <div className="list-modal-body">
          {loaded && entries.length === 0 && <div className="list-empty">{t('hist.empty')}</div>}
          {groups.map((g) => (
            <section key={g.label}>
              <h3 className="list-group">{g.label}</h3>
              {g.items.map((e) => (
                <div key={e.id} className="list-row">
                  <button
                    className="list-row-main"
                    title={e.url}
                    onClick={() => {
                      openNewBrowserTab(e.url)
                      onClose()
                    }}
                  >
                    <Globe size={15} className="list-row-icon" />
                    <span className="list-row-time">{new Date(e.lastVisit).toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit' })}</span>
                    <span className="list-row-title">{e.title || hostOf(e.url)}</span>
                    <span className="list-row-sub">{hostOf(e.url)}</span>
                  </button>
                  <button className="toolbar-icon-btn" title={t('hist.delete')} aria-label={t('hist.delete')} onClick={() => void remove(e.id)}>
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </section>
          ))}
        </div>
      </div>
      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          onClose={() => setMenu(null)}
          items={[
            { label: t('hist.range.hour'), onClick: () => void clear(now - HOUR, t('hist.range.hour')) },
            { label: t('hist.range.day'), onClick: () => void clear(now - 24 * HOUR, t('hist.range.day')) },
            { label: t('hist.range.week'), onClick: () => void clear(now - 7 * 24 * HOUR, t('hist.range.week')) },
            { label: t('hist.range.all'), danger: true, separatorBefore: true, onClick: () => void clear(0, t('hist.range.all')) }
          ]}
        />
      )}
    </div>
  )
}
