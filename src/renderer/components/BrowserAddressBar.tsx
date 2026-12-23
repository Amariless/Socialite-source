import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  RotateCw,
  X,
  Lock,
  LockOpen,
  Search,
  Star,
  Download,
  EllipsisVertical,
  History,
  EyeOff,
  Printer,
  ExternalLink,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Settings2,
  BookMarked,
  Globe,
  TriangleAlert,
  Puzzle
} from 'lucide-react'
import { useStore, zoomKey } from '../state/store'
import ZoomControl from './ZoomControl'
import type { BrowserNavHandle } from './BrowserWebview'
import ContextMenu, { type ContextMenuItem } from './ContextMenu'
import DownloadsPanel from './DownloadsPanel'
import ExtensionsPanel from './ExtensionsPanel'
import { looksLikeUrl, searchEngineName, type Suggestion } from '../../shared/browser'
import { findBookmark, toggleBookmark } from '../lib/browser'
import { useT } from '../lib/i18n'

// Último token de foco ya atendido. Es de módulo (no de componente) porque esta barra se
// vuelve a montar al cambiar entre una red y el navegador: sin esto, un token viejo
// robaría el foco cada vez que se volviera a montar.
let handledFocusToken = 0

// Fila de la lista de sugerencias; `typed` es la primera: lo que se lleva escrito.
type Row = Suggestion & { typed?: boolean }

// Sugerencia con lo que falta por escribir en negrita (como hace Google).
function Completion({ text, typed }: { text: string; typed: string }): JSX.Element {
  const q = typed.trim()
  if (q && text.toLowerCase().startsWith(q.toLowerCase()) && text.length > q.length) {
    return (
      <>
        {text.slice(0, q.length)}
        <b>{text.slice(q.length)}</b>
      </>
    )
  }
  return <>{text}</>
}

// "about:blank" es la URL interna de una pestaña nueva en blanco — no tiene sentido
// mostrársela al usuario, la barra de dirección se ve simplemente vacía (como en
// cualquier navegador real con una pestaña nueva).
const shownUrl = (url: string | undefined): string => (!url || url === 'about:blank' ? '' : url)

export default function BrowserAddressBar({ activeNav }: { activeNav: BrowserNavHandle | null }): JSX.Element {
  const t = useT()
  const tabs = useStore((s) => s.browserTabs)
  const activeId = useStore((s) => s.activeBrowserTabId)
  const draft = useStore((s) => (s.activeBrowserTabId ? s.addressDrafts[s.activeBrowserTabId] : undefined))
  const setAddressDraft = useStore((s) => s.setAddressDraft)
  const focusAddressToken = useStore((s) => s.focusAddressToken)
  const settings = useStore((s) => s.state.settings)
  const bookmarks = useStore((s) => s.bookmarks)
  const downloads = useStore((s) => s.downloads)
  const panel = useStore((s) => s.panel)
  const setPanel = useStore((s) => s.setPanel)
  const openNewBrowserTab = useStore((s) => s.openNewBrowserTab)
  const openSettings = useStore((s) => s.openSettings)
  const setContextMenuOpen = useStore((s) => s.setContextMenuOpen)

  const activeTab = tabs.find((x) => x.id === activeId) ?? null
  // Lo que se ve en la barra: lo que estabas escribiendo (si lo hay) o la dirección de la pestaña.
  const value = draft ?? shownUrl(activeTab?.url)
  const inputRef = useRef<HTMLInputElement | null>(null)
  const menuBtnRef = useRef<HTMLButtonElement | null>(null)
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null)

  // Sugerencias: solo mientras el usuario escribe (no al enfocar ni al cambiar de pestaña).
  const [focused, setFocused] = useState(false)
  const [query, setQuery] = useState('')
  const [local, setLocal] = useState<Suggestion[]>([])
  const [remote, setRemote] = useState<{ q: string; list: string[] }>({ q: '', list: [] })
  const [highlight, setHighlight] = useState(0)
  // Mientras se recorre la lista con las flechas, la barra enseña la sugerencia marcada.
  const [preview, setPreview] = useState<string | null>(null)

  // El atajo Ctrl+L pide el foco incrementando focusAddressToken — lo escuchamos aquí
  // porque somos quienes tenemos la referencia real al input.
  const refocusOnLoad = useRef(false)
  useEffect(() => {
    if (focusAddressToken <= handledFocusToken) return
    const input = inputRef.current
    if (!input) return
    handledFocusToken = focusAddressToken
    input.focus()
    // Un <webview> recién creado puede quedarse con el foco al terminar de montarse; se
    // vuelve a poner el cursor en la barra en cuanto acaba de cargar la pestaña en blanco.
    refocusOnLoad.current = true
    const timer = setTimeout(() => (refocusOnLoad.current = false), 2000)
    return () => {
      clearTimeout(timer)
      refocusOnLoad.current = false
    }
  }, [focusAddressToken])

  useEffect(() => {
    if (!refocusOnLoad.current || !activeTab || activeTab.loading) return
    refocusOnLoad.current = false
    if (!activeTab.url || activeTab.url === 'about:blank') inputRef.current?.focus()
  }, [activeTab?.loading, activeTab?.url])

  useEffect(() => {
    setContextMenuOpen(menu !== null)
  }, [menu, setContextMenuOpen])

  // Al cambiar de pestaña se descartan las sugerencias de la anterior.
  useEffect(() => {
    setQuery('')
    setLocal([])
    setRemote({ q: '', list: [] })
    setHighlight(0)
    setPreview(null)
  }, [activeId])

  const profileId = activeTab?.profileId ?? ''
  useEffect(() => {
    const q = query.trim()
    if (!q || !profileId) {
      setLocal([])
      setRemote({ q: '', list: [] })
      return
    }
    let cancelled = false
    window.socialite.suggestLocal(profileId, q).then((r) => !cancelled && setLocal(r))
    const timer = setTimeout(() => window.socialite.suggestRemote(q).then((list) => !cancelled && setRemote({ q, list })), 70)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [query, profileId])

  const items = useMemo<Row[]>(() => {
    const q = query.trim()
    if (!q) return []
    const seen = new Set<string>([q.toLowerCase()])
    const out: Row[] = [{ kind: 'search', text: q, typed: true }]
    for (const s of local.slice(0, 4)) {
      if (!seen.has(s.text.toLowerCase())) {
        seen.add(s.text.toLowerCase())
        out.push(s)
      }
    }
    // Hasta que llegan las del texto actual, se siguen enseñando las anteriores que aún encajan.
    const lower = q.toLowerCase()
    const list = remote.q === q ? remote.list : remote.list.filter((r) => r.toLowerCase().startsWith(lower))
    for (const text of list) {
      if (!seen.has(text.toLowerCase())) {
        seen.add(text.toLowerCase())
        out.push({ kind: 'search', text })
      }
    }
    return out.slice(0, 9)
  }, [local, remote, query])
  const open = focused && query.trim() !== ''

  // Texto nuevo → la primera fila (lo escrito) vuelve a ser la marcada.
  useEffect(() => setHighlight(0), [query])

  function leaveBar(): void {
    // Como en cualquier navegador: tras buscar, el cursor deja la barra y pasa a la página.
    refocusOnLoad.current = false
    setQuery('')
    setPreview(null)
    inputRef.current?.blur()
    activeNav?.focus()
  }

  function go(text: string): void {
    if (!activeTab) return
    activeNav?.goTo(text)
    leaveBar()
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>): void {
    if (e.nativeEvent.isComposing) return
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && open) {
      e.preventDefault()
      const next = e.key === 'ArrowDown' ? (highlight + 1) % items.length : (highlight - 1 + items.length) % items.length
      setHighlight(next)
      // La primera fila es lo escrito: al llegar a ella, la barra vuelve a su texto.
      setPreview(items[next].typed ? null : items[next].text)
    } else if (e.key === 'Enter') {
      const row = open ? items[highlight] : undefined
      go(row && !row.typed ? row.text : (draft ?? value))
    } else if (e.key === 'Escape') {
      if (open) {
        setQuery('')
        setPreview(null)
      } else {
        if (activeId) setAddressDraft(activeId, null)
        inputRef.current?.blur()
      }
    }
  }

  const bookmark = findBookmark(bookmarks, activeTab)
  const isHttp = !!activeTab && /^https?:\/\//i.test(activeTab.url)
  const failed = !!activeTab?.error
  const secure = !!activeTab && !failed && activeTab.url.startsWith('https://')
  const engine = searchEngineName(settings)
  const active = downloads.some((d) => d.state === 'progressing')

  function menuItems(): ContextMenuItem[] {
    const act = (action: string) => () => window.dispatchEvent(new CustomEvent('socialite:page-action', { detail: action }))
    return [
      { label: t('tab.newPrivate'), icon: EyeOff, onClick: () => useStore.getState().openPrivateWindow() },
      { label: bookmark ? t('bm.remove') : t('bm.add'), icon: Star, disabled: !isHttp, checked: !!bookmark, separatorBefore: true, onClick: () => toggleBookmark(activeTab) },
      { label: t('bm.title'), icon: BookMarked, onClick: () => setPanel('bookmarks') },
      { label: t('hist.title'), icon: History, onClick: () => setPanel('history') },
      { label: t('dl.title'), icon: Download, onClick: () => setPanel('downloads') },
      { label: t('find.label'), icon: Search, separatorBefore: true, onClick: act('find') },
      { label: t('menu.zoomIn'), icon: ZoomIn, onClick: act('zoom-in') },
      { label: t('menu.zoomOut'), icon: ZoomOut, onClick: act('zoom-out') },
      { label: t('menu.zoomReset'), icon: RotateCcw, onClick: act('zoom-reset') },
      { label: t('menu.print'), icon: Printer, disabled: !isHttp, onClick: () => activeNav?.print() },
      { label: t('tool.openSystem'), icon: ExternalLink, disabled: !isHttp, onClick: () => activeTab && window.socialite.openExternal(activeTab.url) },
      { label: t('menu.settings'), icon: Settings2, separatorBefore: true, onClick: () => openSettings(true, 'browser') }
    ]
  }

  return (
    <div className={`browser-address-bar${activeTab?.private ? ' private' : ''}`}>
      <button className="toolbar-icon-btn" title={t('common.back')} aria-label={t('common.back')} disabled={!activeNav?.canGoBack} onClick={() => activeNav?.back()}>
        <ArrowLeft size={15} />
      </button>
      <button className="toolbar-icon-btn" title={t('common.forward')} aria-label={t('common.forward')} disabled={!activeNav?.canGoForward} onClick={() => activeNav?.forward()}>
        <ArrowRight size={15} />
      </button>
      {activeTab?.loading ? (
        <button className="toolbar-icon-btn" title={t('nav.stop')} aria-label={t('nav.stop')} onClick={() => activeNav?.stop()}>
          <X size={15} />
        </button>
      ) : (
        <button className="toolbar-icon-btn" title={t('common.reload')} aria-label={t('common.reload')} onClick={() => activeNav?.reload()}>
          <RotateCw size={14} />
        </button>
      )}

      <div className="browser-address-wrap">
        <span className={`address-lead${(failed || (isHttp && !secure)) && !activeTab?.private ? ' insecure' : ''}`} title={isHttp && !failed ? (secure ? t('addr.secure') : t('addr.insecure')) : undefined}>
          {activeTab?.private ? <EyeOff size={13} /> : failed ? <TriangleAlert size={13} /> : !isHttp ? <Search size={13} /> : secure ? <Lock size={13} /> : <LockOpen size={13} />}
        </span>
        <input
          ref={inputRef}
          className="browser-address-input"
          role="combobox"
          aria-label={t('tab.address', { engine })}
          aria-expanded={open}
          aria-controls="address-suggestions"
          aria-autocomplete="list"
          aria-activedescendant={open ? `address-opt-${highlight}` : undefined}
          value={preview ?? value}
          onChange={(e) => {
            setPreview(null)
            if (activeId) setAddressDraft(activeId, e.target.value)
            setQuery(e.target.value)
          }}
          onKeyDown={onKeyDown}
          onFocus={(e) => {
            setFocused(true)
            e.target.select()
          }}
          onBlur={() => setFocused(false)}
          placeholder={t('tab.address', { engine })}
          spellCheck={false}
          autoComplete="off"
        />
        <button
          className={`address-star${bookmark ? ' on' : ''}`}
          title={bookmark ? t('bm.remove') : t('bm.add')}
          aria-label={bookmark ? t('bm.remove') : t('bm.add')}
          aria-pressed={!!bookmark}
          disabled={!isHttp}
          onClick={() => toggleBookmark(activeTab)}
        >
          <Star size={14} fill={bookmark ? 'currentColor' : 'none'} />
        </button>

        {open && (
          <div className="address-suggest" id="address-suggestions" role="listbox" aria-label={t('addr.suggestions')} onMouseDown={(e) => e.preventDefault()}>
            {items.map((item, i) => (
              <button
                key={`${item.kind}:${item.text}`}
                id={`address-opt-${i}`}
                role="option"
                aria-selected={i === highlight}
                className={`address-suggest-item${i === highlight ? ' selected' : ''}`}
                onMouseEnter={() => setHighlight(i)}
                onClick={() => go(item.text)}
              >
                <span className="address-suggest-icon">
                  {item.kind === 'bookmark' ? <Star size={13} /> : item.kind === 'history' ? <History size={13} /> : item.typed && looksLikeUrl(item.text) ? <Globe size={13} /> : <Search size={13} />}
                </span>
                <span className="address-suggest-text">
                  {item.kind === 'search' ? item.typed ? item.text : <Completion text={item.text} typed={query} /> : item.title || item.text}
                </span>
                {item.kind !== 'search' && item.title && <span className="address-suggest-url">{item.text.replace(/^https?:\/\/(www\.)?/, '')}</span>}
              </button>
            ))}
          </div>
        )}
      </div>

      {activeTab?.wcId !== undefined && <ZoomControl zoomKey={zoomKey({ wcId: activeTab.wcId })} target={{ wcId: activeTab.wcId }} />}
      {downloads.length > 0 && (
        <button className={`toolbar-icon-btn${active ? ' busy' : ''}`} title={t('dl.title')} aria-label={t('dl.title')} aria-expanded={panel === 'downloads'} onClick={() => setPanel(panel === 'downloads' ? null : 'downloads')}>
          <Download size={15} />
        </button>
      )}
      <button className="toolbar-icon-btn" title={t('ext.panel.title')} aria-label={t('ext.panel.title')} aria-expanded={panel === 'extensions'} onClick={() => setPanel(panel === 'extensions' ? null : 'extensions')}>
        <Puzzle size={15} />
      </button>
      <button
        ref={menuBtnRef}
        className="toolbar-icon-btn"
        title={t('menu.title')}
        aria-label={t('menu.title')}
        aria-haspopup="menu"
        onClick={() => {
          const r = menuBtnRef.current?.getBoundingClientRect()
          setMenu({ x: (r?.right ?? 0) - 240, y: (r?.bottom ?? 0) + 4 })
        }}
      >
        <EllipsisVertical size={16} />
      </button>

      {panel === 'downloads' && <DownloadsPanel onClose={() => setPanel(null)} />}
      {panel === 'extensions' && <ExtensionsPanel onClose={() => setPanel(null)} />}
      {menu && <ContextMenu x={menu.x} y={menu.y} items={menuItems()} onClose={() => setMenu(null)} />}
    </div>
  )
}
