import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Search, Trash2, X, EllipsisVertical, Check, Minus, ExternalLink, Link, LayoutGrid, Filter, EyeOff, History as HistoryIcon } from 'lucide-react'
import { useStore } from '../state/store'
import { hostOf, type HistoryEntry } from '../../shared/browser'
import { useLang, useT } from '../lib/i18n'
import ContextMenu, { type ContextMenuItem } from './ContextMenu'
import Favicon from './Favicon'

const HOUR = 3_600_000
const LIMIT = 800

// El historial como pestaña propia: se busca, se filtra por sitio y se borra de uno en uno
// o por lotes. Con algo marcado, un clic en cualquier parte de una fila marca o desmarca.
function HistoryPage({ profileId, visible }: { profileId: string; visible: boolean }): JSX.Element {
  const t = useT()
  const lang = useLang()
  const openNewBrowserTab = useStore((s) => s.openNewBrowserTab)
  const confirmAction = useStore((s) => s.confirmAction)
  const toast = useStore((s) => s.toast)
  const saveHistory = useStore((s) => s.state.settings.saveHistory)
  const favicons = useRef<Record<string, string>>({})
  const [, bump] = useState(0)

  const [query, setQuery] = useState('')
  const [host, setHost] = useState<string | null>(null)
  const [entries, setEntries] = useState<HistoryEntry[]>([])
  const [loaded, setLoaded] = useState(false)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [leaving, setLeaving] = useState<Set<string>>(new Set())
  const [menu, setMenu] = useState<{ x: number; y: number; items: ContextMenuItem[] } | null>(null)
  const lastClicked = useRef<string | null>(null)
  const root = useRef<HTMLDivElement>(null)

  const reload = useCallback(async (): Promise<void> => {
    const list = await window.socialite.getHistory(profileId, query.trim(), LIMIT, host ?? undefined)
    setEntries(list)
    setLoaded(true)
    // Lo que ya no está en la lista deja de estar marcado.
    setSelected((prev) => {
      const ids = new Set(list.map((e) => e.id))
      const next = new Set([...prev].filter((id) => ids.has(id)))
      return next.size === prev.size ? prev : next
    })
  }, [profileId, query, host])

  useEffect(() => {
    const timer = setTimeout(() => void reload(), query ? 150 : 0)
    return () => clearTimeout(timer)
  }, [reload, query])

  // Las visitas nuevas aparecen sin recargar a mano al volver a la pestaña.
  useEffect(() => {
    const onFocus = (): void => void reload()
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [reload])

  // La pestaña sigue montada aunque no se vea: al volver a ella se ponen al día las visitas.
  useEffect(() => {
    if (!visible) return
    void reload()
    window.socialite.getFavicons().then((f) => {
      favicons.current = f
      bump((n) => n + 1)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible])

  const selecting = selected.size > 0

  // Un formateador por idioma: toLocale…String crea uno nuevo en cada llamada y aquí van
  // cientos de filas.
  const [dayFormat, timeFormat] = useMemo(
    () => [new Intl.DateTimeFormat(lang, { weekday: 'long', day: 'numeric', month: 'long' }), new Intl.DateTimeFormat(lang, { hour: '2-digit', minute: '2-digit' })],
    [lang]
  )

  // --- Agrupar por día ---
  const groups = useMemo(() => {
    const startOfToday = new Date().setHours(0, 0, 0, 0)
    const dayLabel = (ts: number): string => {
      if (ts >= startOfToday) return t('hist.today')
      if (ts >= startOfToday - 86_400_000) return t('hist.yesterday')
      return dayFormat.format(ts)
    }
    const out: { label: string; items: HistoryEntry[] }[] = []
    for (const e of entries) {
      const label = dayLabel(e.lastVisit)
      const last = out[out.length - 1]
      if (last && last.label === label) last.items.push(e)
      else out.push({ label, items: [e] })
    }
    return out
  }, [entries, dayFormat, t])

  const order = useMemo(() => entries.map((e) => e.id), [entries])

  function toggle(id: string, range = false): void {
    setSelected((prev) => {
      const next = new Set(prev)
      if (range && lastClicked.current) {
        const a = order.indexOf(lastClicked.current)
        const b = order.indexOf(id)
        if (a >= 0 && b >= 0) {
          const [from, to] = a < b ? [a, b] : [b, a]
          const add = !prev.has(id)
          for (let i = from; i <= to; i++) add ? next.add(order[i]) : next.delete(order[i])
          return next
        }
      }
      next.has(id) ? next.delete(id) : next.add(id)
      return next
    })
    lastClicked.current = id
  }

  function toggleGroup(items: HistoryEntry[]): void {
    setSelected((prev) => {
      const next = new Set(prev)
      const all = items.every((e) => prev.has(e.id))
      for (const e of items) all ? next.delete(e.id) : next.add(e.id)
      return next
    })
  }

  // Borra con una salida suave, avisa y deja deshacer.
  async function removeEntries(list: HistoryEntry[], run: () => Promise<HistoryEntry[]>): Promise<void> {
    setLeaving(new Set(list.map((e) => e.id)))
    await new Promise((r) => setTimeout(r, 170))
    const gone = await run()
    setLeaving(new Set())
    setSelected(new Set())
    await reload()
    const n = gone.length
    if (n === 0) return
    toast(n === 1 ? t('hist.removed.one') : t('hist.removed.many', { n }), 'success', {
      label: t('common.undo'),
      run: () => {
        void window.socialite.restoreHistory(profileId, gone).then(() => {
          void reload()
          toast(t('hist.restored', { n }), 'info')
        })
      }
    })
  }

  const removeIds = (ids: string[]): Promise<void> => removeEntries(entries.filter((e) => ids.includes(e.id)), () => window.socialite.deleteHistory(ids))

  async function removeHost(h: string): Promise<void> {
    const mine = entries.filter((e) => hostOf(e.url) === h)
    const ok = await confirmAction({ title: t('hist.site.removeAll', { host: h }), message: t('hist.site.removeAll.confirm', { host: h }), confirmLabel: t('hist.clear.action'), danger: true })
    if (!ok) return
    await removeEntries(mine, () => window.socialite.deleteHistoryHost(profileId, h))
  }

  async function clearRange(since: number, label: string): Promise<void> {
    const ok = await confirmAction({ title: t('hist.clear'), message: t('hist.clear.confirm', { range: label }), confirmLabel: t('hist.clear.action'), danger: true })
    if (!ok) return
    const n = await window.socialite.clearHistory(profileId, since)
    setSelected(new Set())
    await reload()
    toast(n > 0 ? t('hist.cleared', { n }) : t('hist.clearedNone'), n > 0 ? 'success' : 'info')
  }

  function openRangeMenu(e: React.MouseEvent<HTMLElement>): void {
    const r = e.currentTarget.getBoundingClientRect()
    const now = Date.now()
    setMenu({
      x: r.right - 220,
      y: r.bottom + 4,
      items: [
        { label: t('hist.range.hour'), onClick: () => void clearRange(now - HOUR, t('hist.range.hour')) },
        { label: t('hist.range.day'), onClick: () => void clearRange(now - 24 * HOUR, t('hist.range.day')) },
        { label: t('hist.range.week'), onClick: () => void clearRange(now - 7 * 24 * HOUR, t('hist.range.week')) },
        { label: t('hist.range.all'), danger: true, separatorBefore: true, onClick: () => void clearRange(0, t('hist.range.all')) }
      ]
    })
  }

  function rowMenu(e: React.MouseEvent<HTMLElement>, entry: HistoryEntry): void {
    const h = hostOf(entry.url)
    const r = e.currentTarget.getBoundingClientRect()
    const items: ContextMenuItem[] = [
      { label: t('bm.openNew'), icon: ExternalLink, onClick: () => openNewBrowserTab(entry.url, { profileId }) },
      { label: t('hist.openPrivate'), icon: EyeOff, onClick: () => void window.socialite.openPrivateWindow(profileId, entry.url) },
      { label: t('tab.copyUrl'), icon: Link, onClick: () => void navigator.clipboard.writeText(entry.url).then(() => toast(t('toast.linkCopied'), 'success')) },
      { label: t('newtab.addCurrent'), icon: LayoutGrid, onClick: () => void window.socialite.addShortcut(profileId, entry.url, entry.title || h, favicons.current[h]).then(() => toast(t('toast.shortcutAdded', { name: entry.title || h }), 'success')) }
    ]
    // Si ya se ve solo este sitio, "ver solo este sitio" no tiene sentido.
    if (host !== h) items.push({ label: t('hist.site.only', { host: h }), icon: Filter, separatorBefore: true, onClick: () => setHost(h) })
    items.push(
      { label: t('hist.delete'), icon: Trash2, separatorBefore: host === h, onClick: () => void removeIds([entry.id]) },
      { label: t('hist.site.removeAll', { host: h }), icon: Trash2, danger: true, onClick: () => void removeHost(h) }
    )
    setMenu({ x: r.right - 250, y: r.bottom + 4, items })
  }

  // Atajos de la página: Esc suelta la selección, Ctrl+A marca todo lo que se ve.
  function onKeyDown(e: React.KeyboardEvent): void {
    const inField = (e.target as HTMLElement).tagName === 'INPUT'
    if (e.key === 'Escape' && selecting) {
      e.stopPropagation()
      setSelected(new Set())
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a' && !inField) {
      e.preventDefault()
      setSelected(new Set(order))
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && selecting && !inField) {
      e.preventDefault()
      void removeIds([...selected])
    }
  }

  const allSelected = entries.length > 0 && selected.size === entries.length

  return (
    <div className="history-page" ref={root} tabIndex={-1} onKeyDown={onKeyDown}>
      <div className="history-inner">
        <header className="history-head">
          <h1>
            <HistoryIcon size={20} /> {t('hist.title')}
          </h1>
          {!saveHistory && <div className="history-note">{t('hist.off')}</div>}
          <div className="history-toolbar">
            {selecting ? (
              <div className="history-selection" role="toolbar" aria-label={t('hist.selection')}>
                <button className="history-check on" role="checkbox" aria-checked={allSelected ? true : 'mixed'} aria-label={t('hist.selectAll')} onClick={() => setSelected(allSelected ? new Set() : new Set(order))}>
                  {allSelected ? <Check size={13} /> : <Minus size={13} />}
                </button>
                <strong>{t('hist.selected', { n: selected.size })}</strong>
                <span className="grow" />
                <button className="btn btn-danger" onClick={() => void removeIds([...selected])}>
                  <Trash2 size={14} /> {t('hist.delete')}
                </button>
                <button className="btn btn-ghost" onClick={() => setSelected(new Set())}>
                  {t('common.cancel')}
                </button>
              </div>
            ) : (
              <>
                <div className="history-search">
                  <Search size={15} />
                  <input aria-label={t('hist.search')} placeholder={t('hist.search')} value={query} onChange={(e) => setQuery(e.target.value)} />
                  {query && (
                    <button className="toolbar-icon-btn" aria-label={t('common.clear')} onClick={() => setQuery('')}>
                      <X size={13} />
                    </button>
                  )}
                </div>
                <button className="btn btn-secondary" onClick={openRangeMenu}>
                  <Trash2 size={14} /> {t('hist.clear')}…
                </button>
              </>
            )}
          </div>
          {host && (
            <div className="history-filter">
              <span className="history-chip">
                <Filter size={12} /> {t('hist.filter', { host })}
                <button aria-label={t('hist.filter.remove')} title={t('hist.filter.remove')} onClick={() => setHost(null)}>
                  <X size={12} />
                </button>
              </span>
            </div>
          )}
        </header>

        <div className="history-body">
          {loaded && entries.length === 0 && <div className="list-empty">{query || host ? t('hist.noResults') : t('hist.empty')}</div>}
          {groups.map((g) => {
            const all = g.items.every((e) => selected.has(e.id))
            const some = g.items.some((e) => selected.has(e.id))
            return (
              <section key={g.label} className="history-group">
                <h2 className="history-day">
                  <button className={`history-check${some ? ' on' : ''}`} role="checkbox" aria-checked={all ? true : some ? 'mixed' : false} aria-label={t('hist.selectDay', { day: g.label })} onClick={() => toggleGroup(g.items)}>
                    {all ? <Check size={13} /> : some ? <Minus size={13} /> : null}
                  </button>
                  {g.label}
                </h2>
                {g.items.map((e) => {
                  const h = hostOf(e.url)
                  const on = selected.has(e.id)
                  return (
                    <div
                      key={e.id}
                      className={`history-row${on ? ' selected' : ''}${leaving.has(e.id) ? ' leaving' : ''}${selecting ? ' selecting' : ''}`}
                      onClick={(ev) => {
                        // Con algo marcado, el clic en cualquier parte de la fila marca/desmarca.
                        if (selecting) toggle(e.id, ev.shiftKey)
                        else openNewBrowserTab(e.url, { profileId })
                      }}
                      onContextMenu={(ev) => {
                        ev.preventDefault()
                        rowMenu(ev, e)
                      }}
                      title={e.url}
                    >
                      <button
                        className={`history-check${on ? ' on' : ''}`}
                        role="checkbox"
                        aria-checked={on}
                        aria-label={t('hist.select', { title: e.title || h })}
                        onClick={(ev) => {
                          ev.stopPropagation()
                          toggle(e.id, ev.shiftKey)
                        }}
                      >
                        {on && <Check size={13} />}
                      </button>
                      <span className="history-time">{timeFormat.format(e.lastVisit)}</span>
                      <Favicon src={favicons.current[h]} className="history-favicon" />
                      <span className="history-title">{e.title || h}</span>
                      <span className="history-host">{h}</span>
                      <button
                        className="toolbar-icon-btn history-more"
                        title={t('hist.more')}
                        aria-label={t('hist.moreAria', { host: h })}
                        aria-haspopup="menu"
                        onClick={(ev) => {
                          ev.stopPropagation()
                          rowMenu(ev, e)
                        }}
                      >
                        <EllipsisVertical size={15} />
                      </button>
                    </div>
                  )
                })}
              </section>
            )
          })}
        </div>
      </div>
      {menu && <ContextMenu x={menu.x} y={menu.y} items={menu.items} onClose={() => setMenu(null)} />}
    </div>
  )
}

// La pestaña sigue montada aunque no se vea: sin memo repintaba sus cientos de filas cada
// vez que cambiaba cualquier otra pestaña.
export default memo(HistoryPage)
