import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Search, Globe, Star, History, Settings2, Plus, EyeOff, BookMarked, Download, CirclePlus } from 'lucide-react'
import { useStore, openInstance } from '../state/store'
import { getCatalogEntry } from '../../shared/catalog'
import { foldText, hostOf, looksLikeUrl, resolveInput, searchEngineName, type HistoryEntry } from '../../shared/browser'
import ServiceIcon from './ServiceIcon'
import Favicon from './Favicon'
import { browserProfileId } from '../lib/browser'
import { SETTINGS_TAB_LABEL, findSettings } from '../lib/settingsIndex'
import { useT, profileLabel } from '../lib/i18n'
import { useEscapeClose } from '../hooks/useEscapeClose'
import { useFocusTrap } from '../hooks/useFocusTrap'

type Group = 'networks' | 'tabs' | 'actions' | 'settings' | 'bookmarks' | 'history' | 'web'

interface Result {
  id: string
  group: Group
  label: string
  note?: string
  icon: ReactNode
  run: () => void
}

// Ctrl K: un solo sitio para saltar a cualquier cosa (redes, pestañas, marcadores,
// historial, ajustes y acciones) o buscar en la web.
export default function CommandPalette({ onClose }: { onClose: () => void }): JSX.Element {
  const t = useT()
  // Escape y Tab valen con el foco donde esté, no solo dentro del campo.
  useEscapeClose(onClose)
  const trapRef = useFocusTrap<HTMLDivElement>()
  const state = useStore((s) => s.state)
  const browserTabs = useStore((s) => s.browserTabs)
  const bookmarks = useStore((s) => s.bookmarks)
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState(0)
  const [visits, setVisits] = useState<HistoryEntry[]>([])
  const listRef = useRef<HTMLDivElement>(null)
  const q = query.trim()

  useEffect(() => {
    if (q.length < 2) {
      setVisits([])
      return
    }
    let cancelled = false
    const timer = setTimeout(() => window.socialite.getHistory(browserProfileId(), q, 5).then((list) => !cancelled && setVisits(list)), 90)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [q])

  const results = useMemo<Result[]>(() => {
    const words = foldText(q).split(/\s+/).filter(Boolean)
    const matches = (text: string): boolean => {
      const folded = foldText(text)
      return words.every((w) => folded.includes(w))
    }
    const take = (group: Group, list: Result[], max: number): Result[] => list.filter((r) => r.group === group && matches(`${r.label} ${r.note ?? ''}`)).slice(0, max)
    const store = useStore.getState
    const profileName = (id: string): string => {
      const p = state.profiles.find((x) => x.id === id)
      return p ? profileLabel(p, t) : ''
    }

    const networks: Result[] = state.profiles.flatMap((p) =>
      p.services.flatMap((s) => {
        const entry = getCatalogEntry(s.catalogId)
        if (!entry) return []
        return [{ id: s.instanceId, group: 'networks' as const, label: s.customName || entry.name, note: profileLabel(p, t), icon: <ServiceIcon service={entry} size={20} radius={6} />, run: () => void openInstance(p.id, s.instanceId) }]
      })
    )
    const tabs: Result[] = browserTabs
      .filter((tab) => !tab.closing && tab.url !== 'about:blank')
      .map((tab) => ({
        id: tab.id,
        group: 'tabs',
        label: tab.title || hostOf(tab.url),
        note: tab.profileId === state.settings.activeProfileId ? hostOf(tab.url) : `${hostOf(tab.url)} · ${profileName(tab.profileId)}`,
        icon: <Favicon src={tab.favicon} size={16} />,
        run: () => {
          void (async () => {
            if (tab.profileId !== store().state.settings.activeProfileId) await window.socialite.setActiveProfile(tab.profileId)
            // El cambio de perfil llega por su lado; la pestaña se elige cuando ya está.
            setTimeout(() => store().setActiveBrowserTab(tab.id), 0)
          })()
        }
      }))

    const openPanel = (panel: 'history' | 'bookmarks' | 'downloads'): void => {
      const s = store()
      // La lista de descargas cuelga de la barra del navegador: hace falta estar en él.
      if (panel === 'downloads') {
        const mine = s.browserTabs.find((x) => x.profileId === s.state.settings.activeProfileId && !x.closing)
        if (mine) s.setActiveBrowserTab(s.activeBrowserTabId ?? mine.id)
        else s.openNewBrowserTab()
      }
      store().setPanel(panel)
    }
    const action = (id: string, label: string, icon: ReactNode, run: () => void): Result => ({ id, group: 'actions', label, icon, run })
    const actions: Result[] = [
      action('new-tab', t('tab.new'), <Plus size={16} />, () => void store().openNewBrowserTab()),
      action('private-tab', t('tab.newPrivate'), <EyeOff size={16} />, () => store().openPrivateWindow()),
      action('add', t('sb.add'), <CirclePlus size={16} />, () => store().openAddService(true)),
      action('history', t('hist.title'), <History size={16} />, () => openPanel('history')),
      action('bookmarks', t('bm.title'), <BookMarked size={16} />, () => openPanel('bookmarks')),
      action('downloads', t('dl.title'), <Download size={16} />, () => openPanel('downloads')),
      action('settings', t('rail.settings'), <Settings2 size={16} />, () => store().openSettings(true))
    ]

    if (!q) return [...take('networks', networks, 20), ...take('tabs', tabs, 8), ...actions]

    const settings: Result[] = findSettings(t, q)
      .slice(0, 5)
      .map((s) => ({ id: s.label, group: 'settings', label: t(s.label), note: t(SETTINGS_TAB_LABEL[s.tab]), icon: <Settings2 size={16} />, run: () => store().openSettings(true, s.tab, s.label) }))
    const profileId = browserProfileId()
    const mine = bookmarks.filter((b) => b.profileId === profileId)
    const marks: Result[] = mine.map((b) => ({ id: b.id, group: 'bookmarks', label: b.title, note: hostOf(b.url), icon: <Star size={16} />, run: () => void store().openNewBrowserTab(b.url) }))
    const shownMarks = take('bookmarks', marks, 5)
    // El historial ya llega filtrado (también por la dirección, que aquí no se ve entera).
    // Lo que ya sale como marcador no se repite debajo.
    const bare = (url: string): string => url.replace(/\/$/, '')
    const marked = new Set(mine.filter((b) => shownMarks.some((r) => r.id === b.id)).map((b) => bare(b.url)))
    const history: Result[] = visits
      .filter((v) => !marked.has(bare(v.url)))
      .map((v) => ({ id: v.id, group: 'history', label: v.title || hostOf(v.url), note: hostOf(v.url), icon: <Globe size={16} />, run: () => void store().openNewBrowserTab(v.url) }))
    const prefs = state.settings
    const web: Result = {
      id: 'web',
      group: 'web',
      label: looksLikeUrl(q) ? q : t('cmd.webSearch', { text: q, engine: searchEngineName(prefs) }),
      icon: looksLikeUrl(q) ? <Globe size={16} /> : <Search size={16} />,
      run: () => {
        const url = resolveInput(q, prefs)
        if (url) store().openNewBrowserTab(url)
      }
    }
    return [...take('networks', networks, 8), ...take('tabs', tabs, 6), ...shownMarks, ...take('actions', actions, 7), ...settings, ...history, web]
  }, [q, state, browserTabs, bookmarks, visits, t])

  const index = Math.min(selected, results.length - 1)
  useEffect(() => setSelected(0), [q])
  useEffect(() => {
    listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [index])

  function pick(r: Result): void {
    onClose()
    r.run()
  }

  function onKeyDown(e: React.KeyboardEvent): void {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      if (results.length > 0) setSelected((index + (e.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length)
    } else if (e.key === 'Enter' && results[index]) {
      pick(results[index])
    }
  }

  return (
    <div className="modal-overlay command-overlay" onMouseDown={onClose}>
      <div ref={trapRef} className="command-palette" role="dialog" aria-modal="true" aria-label={t('cmd.label')} onMouseDown={(e) => e.stopPropagation()}>
        <input
          autoFocus
          className="command-input"
          spellCheck={false}
          aria-label={t('cmd.label')}
          role="combobox"
          aria-expanded="true"
          aria-controls="command-listbox"
          aria-activedescendant={results[index] ? `command-opt-${index}` : undefined}
          placeholder={t('cmd.placeholder')}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onKeyDown}
        />
        <div ref={listRef} className="command-results" id="command-listbox" role="listbox" aria-label={t('cmd.results')}>
          {results.map((r, i) => (
            <Fragment key={`${r.group}:${r.id}`}>
              {r.group !== 'web' && r.group !== results[i - 1]?.group && (
                <div className="command-group" role="presentation">
                  {t(`cmd.group.${r.group}`)}
                </div>
              )}
              <button id={`command-opt-${i}`} role="option" aria-selected={i === index} tabIndex={-1} className={`command-item${i === index ? ' selected' : ''}${r.group === 'web' ? ' web' : ''}`} onClick={() => pick(r)} onMouseMove={() => setSelected(i)}>
                <span className="command-icon">{r.icon}</span>
                <span className="command-label">{r.label}</span>
                {r.note && <small>{r.note}</small>}
              </button>
            </Fragment>
          ))}
          {results.length === 0 && <div className="list-empty">{t('cmd.none')}</div>}
        </div>
      </div>
    </div>
  )
}
