import { useEffect, useMemo, useRef, useState } from 'react'
import { X, EyeOff, History as HistoryIcon } from 'lucide-react'
import { useStore, type BrowserTab } from '../state/store'
import { foldText, hostOf } from '../../shared/browser'
import Favicon from './Favicon'
import { useEscapeClose } from '../hooks/useEscapeClose'
import { useFocusTrap } from '../hooks/useFocusTrap'
import { useT } from '../lib/i18n'

// Todas las pestañas del perfil con su título completo y un buscador: para cuando en la
// tira ya no se distinguen.
export default function TabList({ tabs, onClose }: { tabs: BrowserTab[]; onClose: () => void }): JSX.Element {
  const t = useT()
  useEscapeClose(onClose)
  const trapRef = useFocusTrap<HTMLDivElement>()
  const activeId = useStore((s) => s.activeBrowserTabId)
  const setActiveBrowserTab = useStore((s) => s.setActiveBrowserTab)
  const closeBrowserTab = useStore((s) => s.closeBrowserTab)
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState(0)
  const listRef = useRef<HTMLDivElement>(null)

  const label = (tab: BrowserTab): string => (tab.page === 'history' ? t('hist.title') : !tab.url || tab.url === 'about:blank' ? t('tab.new') : tab.title || hostOf(tab.url))
  const results = useMemo(() => {
    const q = foldText(query.trim())
    return tabs.filter((tab) => !tab.closing && (!q || foldText(`${label(tab)} ${tab.url}`).includes(q)))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tabs, query])
  const index = Math.min(selected, results.length - 1)

  useEffect(() => setSelected(0), [query])
  useEffect(() => {
    listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [index])

  function pick(id: string): void {
    setActiveBrowserTab(id)
    onClose()
  }

  return (
    <>
      <div className="context-menu-backdrop" onMouseDown={onClose} />
      <div ref={trapRef} className="tab-list" role="dialog" aria-label={t('tabs.search')}>
        <input
          autoFocus
          className="text-input"
          spellCheck={false}
          role="combobox"
          aria-expanded="true"
          aria-controls="tab-list-items"
          aria-label={t('tabs.search')}
          placeholder={t('tabs.search')}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault()
              if (results.length > 0) setSelected((index + (e.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length)
            } else if (e.key === 'Enter' && results[index]) {
              pick(results[index].id)
            }
          }}
        />
        <div ref={listRef} className="tab-list-items" id="tab-list-items" role="listbox">
          {results.length === 0 && <div className="list-empty">{t('tabs.none')}</div>}
          {results.map((tab, i) => (
            <div key={tab.id} role="option" aria-selected={i === index} className={`tab-list-row${i === index ? ' selected' : ''}${tab.id === activeId ? ' current' : ''}`} onMouseMove={() => setSelected(i)}>
              <button className="tab-list-main" title={tab.url} onClick={() => pick(tab.id)}>
                {tab.page === 'history' ? <HistoryIcon size={14} /> : tab.private ? <EyeOff size={14} /> : <Favicon src={tab.favicon} size={16} />}
                <span className="tab-list-text">
                  <span className="tab-list-title">{label(tab)}</span>
                  {tab.url && tab.url !== 'about:blank' && !tab.page && <span className="tab-list-host">{hostOf(tab.url)}</span>}
                </span>
              </button>
              <button className="toolbar-icon-btn" aria-label={t('tab.closeNamed', { label: label(tab) })} title={t('tab.close')} onClick={() => closeBrowserTab(tab.id)}>
                <X size={14} />
              </button>
            </div>
          ))}
        </div>
      </div>
    </>
  )
}
