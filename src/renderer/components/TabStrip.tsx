import { useEffect, useMemo, useRef, useState } from 'react'
import { Plus, X, Copy, EyeOff, History as HistoryIcon, Pin, PinOff, Moon, Volume2, VolumeX, RotateCw, Link, LayoutGrid, ChevronDown, TriangleAlert } from 'lucide-react'
import { useStore, useActiveProfile } from '../state/store'
import { tabNav } from '../lib/browser'
import ContextMenu, { type ContextMenuItem } from './ContextMenu'
import Favicon from './Favicon'
import TabList from './TabList'
import { useT } from '../lib/i18n'
import { hostOf } from '../../shared/browser'
import { effectiveCombos } from '../../shared/shortcuts'

// Las pestañas del perfil activo, en la barra de título. Están a la vista también mientras
// se usa una red, así un enlace abierto en una pestaña nunca se siente "perdido".
export default function TabStrip(): JSX.Element {
  const t = useT()
  const allTabs = useStore((s) => s.browserTabs)
  const profileId = useActiveProfile()?.id
  const tabs = useMemo(() => allTabs.filter((x) => x.profileId === profileId), [allTabs, profileId])
  const activeId = useStore((s) => s.activeBrowserTabId)
  // La pestaña "seleccionada" solo lo está mientras se ve el panel de navegador; al
  // pasar a una red, ninguna pestaña debe seguir viéndose marcada.
  const inBrowserView = useStore((s) => s.mainView === 'browser')
  const setActiveBrowserTab = useStore((s) => s.setActiveBrowserTab)
  const closeBrowserTab = useStore((s) => s.closeBrowserTab)
  const closeOtherTabs = useStore((s) => s.closeOtherTabs)
  const closeTabsToRight = useStore((s) => s.closeTabsToRight)
  const openNewBrowserTab = useStore((s) => s.openNewBrowserTab)
  const togglePinTab = useStore((s) => s.togglePinTab)
  const moveBrowserTab = useStore((s) => s.moveBrowserTab)
  const updateBrowserTab = useStore((s) => s.updateBrowserTab)
  const setContextMenuOpen = useStore((s) => s.setContextMenuOpen)

  const [tabMenu, setTabMenu] = useState<{ x: number; y: number; tabId: string } | null>(null)
  const [dragId, setDragId] = useState<string | null>(null)
  const [dropId, setDropId] = useState<string | null>(null)
  const stripRef = useRef<HTMLDivElement>(null)
  const listOpen = useStore((s) => s.panel === 'tabs')
  const tabListCombo = useStore((s) => effectiveCombos('tab-list', s.state.settings.shortcuts)[0])
  const setPanel = useStore((s) => s.setPanel)

  // La de delante siempre a la vista, aunque la tira no quepa entera. Se repite al
  // cambiar el ancho (ventana o panel) y cuando acaba la animación de entrada.
  useEffect(() => {
    const strip = stripRef.current
    if (!strip) return
    const reveal = (): void => {
      const el = strip.querySelector<HTMLElement>(`[data-tab="${activeId}"]`)
      if (!el) return
      const box = strip.getBoundingClientRect()
      const own = el.getBoundingClientRect()
      if (own.left < box.left) strip.scrollLeft -= box.left - own.left
      else if (own.right > box.right) strip.scrollLeft += own.right - box.right
    }
    reveal()
    const timer = setTimeout(reveal, 180)
    const observer = new ResizeObserver(reveal)
    observer.observe(strip)
    return () => {
      clearTimeout(timer)
      observer.disconnect()
    }
  }, [activeId, tabs.length, inBrowserView])

  useEffect(() => {
    setContextMenuOpen(tabMenu !== null)
  }, [tabMenu, setContextMenuOpen])

  function tabMenuItems(tabId: string): ContextMenuItem[] {
    const tab = tabs.find((x) => x.id === tabId)
    if (!tab) return []
    const live = tabs.filter((x) => !x.closing)
    const idx = live.findIndex((x) => x.id === tabId)
    const canCopy = /^https?:\/\//i.test(tab.url)
    return [
      { label: t('common.reload'), icon: RotateCw, disabled: !canCopy, onClick: () => tabNav.get(tabId)?.reload() },
      { label: t('tab.duplicate'), icon: Copy, onClick: () => openNewBrowserTab(tab.url, { private: tab.private }) },
      { label: tab.pinned ? t('tab.unpin') : t('tab.pin'), icon: tab.pinned ? PinOff : Pin, onClick: () => togglePinTab(tabId) },
      { label: tab.muted ? t('tab.unmute') : t('tab.mute'), icon: tab.muted ? Volume2 : VolumeX, onClick: () => updateBrowserTab(tabId, { muted: !tab.muted }) },
      { label: t('tab.sleep'), icon: Moon, disabled: !!tab.asleep || (inBrowserView && tabId === activeId), onClick: () => tabNav.get(tabId)?.sleep() },
      { label: t('tab.copyUrl'), icon: Link, disabled: !canCopy, onClick: () => void navigator.clipboard.writeText(tab.url).then(() => useStore.getState().toast(t('toast.linkCopied'), 'success')) },
      { label: t('newtab.addCurrent'), icon: LayoutGrid, disabled: !canCopy || !!tab.private, onClick: () => void window.socialite.addShortcut(tab.profileId, tab.url, tab.title, tab.favicon) },
      { label: t('tab.close'), icon: X, separatorBefore: true, onClick: () => closeBrowserTab(tabId) },
      { label: t('tab.closeOthers'), icon: X, disabled: live.length < 2, onClick: () => closeOtherTabs(tabId) },
      { label: t('tab.closeRight'), icon: X, danger: true, disabled: idx < 0 || idx === live.length - 1, onClick: () => closeTabsToRight(tabId) }
    ]
  }

  return (
    <>
      <div className="browser-tab-zone">
      <div
        ref={stripRef}
        className="browser-tab-strip"
        // La rueda normal recorre la tira en horizontal.
        onWheel={(e) => {
          if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) e.currentTarget.scrollLeft += e.deltaY
        }}
      >
        {tabs.map((tab) => {
          // Mientras carga se conserva el título que tenía (el icono gira): cambiarlo por
          // "Cargando…" en cada página hacía parpadear la tira.
          const tabLabel = tab.title || hostOf(tab.url) || t(tab.loading ? 'tab.loading' : 'tab.new')
          const blank = !tab.url || tab.url === 'about:blank'
          const label = tab.page === 'history' ? t('hist.title') : blank ? t('tab.new') : tabLabel
          const selected = inBrowserView && tab.id === activeId
          return (
            <div
              key={tab.id}
              className={`browser-tab${selected ? ' active' : ''}${tab.closing ? ' closing' : ''}${tab.pinned ? ' pinned' : ''}${tab.private ? ' private' : ''}${tab.asleep ? ' asleep' : ''}${dropId === tab.id ? ' drop-target' : ''}${dragId === tab.id ? ' dragging' : ''}${Date.now() - tab.createdAt < 250 ? ' entering' : ''}`}
              role="button"
              data-tab={tab.id}
              tabIndex={0}
              title={tab.asleep ? t('sb.asleep', { name: label }) : label}
              aria-label={t('tab.aria', { label: tab.asleep ? t('sb.asleep', { name: label }) : label })}
              aria-pressed={selected}
              draggable={!tab.closing}
              onDragStart={(e) => {
                setDragId(tab.id)
                e.dataTransfer.effectAllowed = 'move'
                e.dataTransfer.setData('text/plain', tab.id)
              }}
              onDragOver={(e) => {
                if (!dragId || dragId === tab.id) return
                e.preventDefault()
                if (dropId !== tab.id) setDropId(tab.id)
              }}
              onDrop={(e) => {
                e.preventDefault()
                if (dragId) moveBrowserTab(dragId, tab.id)
                setDragId(null)
                setDropId(null)
              }}
              onDragEnd={() => {
                setDragId(null)
                setDropId(null)
              }}
              onClick={() => setActiveBrowserTab(tab.id)}
              onKeyDown={(e) => {
                if (e.target !== e.currentTarget) return
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  setActiveBrowserTab(tab.id)
                }
              }}
              // Clic con la rueda del ratón (botón central) cierra la pestaña, como en
              // cualquier navegador. Hay que frenar el botón central también en
              // mousedown: si no, Chromium entra en modo autoscroll con ese botón y el
              // clic (evento auxclick) nunca llega a dispararse.
              onMouseDown={(e) => {
                if (e.button === 1) e.preventDefault()
              }}
              onAuxClick={(e) => {
                if (e.button === 1) {
                  e.preventDefault()
                  closeBrowserTab(tab.id)
                }
              }}
              onContextMenu={(e) => {
                e.preventDefault()
                setTabMenu({ x: e.clientX, y: e.clientY, tabId: tab.id })
              }}
            >
              {tab.loading ? (
                <span className="tab-spinner" aria-hidden="true" />
              ) : tab.error ? (
                <TriangleAlert size={14} className="browser-tab-private failed" />
              ) : tab.page === 'history' ? (
                <HistoryIcon size={14} className="browser-tab-favicon" />
              ) : tab.private ? (
                <EyeOff size={14} className="browser-tab-private" />
              ) : (
                <Favicon src={tab.favicon} className="browser-tab-favicon" />
              )}
              {!tab.pinned && <span className="browser-tab-title">{label}</span>}
              {!tab.pinned && (tab.audible || tab.muted) && (
                <button
                  className="browser-tab-audio"
                  title={tab.muted ? t('tab.unmute') : t('tab.mute')}
                  aria-label={tab.muted ? t('tab.unmute') : t('tab.mute')}
                  onClick={(e) => {
                    e.stopPropagation()
                    updateBrowserTab(tab.id, { muted: !tab.muted })
                  }}
                >
                  {tab.muted ? <VolumeX size={12} /> : <Volume2 size={12} />}
                </button>
              )}
              {!tab.pinned && (
                <button
                  className="browser-tab-close"
                  aria-label={t('tab.closeNamed', { label })}
                  onClick={(e) => {
                    e.stopPropagation()
                    closeBrowserTab(tab.id)
                  }}
                >
                  <X size={13} />
                </button>
              )}
            </div>
          )
        })}
      </div>
        <button className="browser-tab-new" title={t('tab.new')} aria-label={t('tab.new')} onClick={() => openNewBrowserTab()}>
          <Plus size={16} />
        </button>
        {tabs.length >= 5 && (
          <button className="browser-tab-new" title={tabListCombo ? `${t('tabs.list')} (${tabListCombo})` : t('tabs.list')} aria-label={t('tabs.list')} aria-haspopup="dialog" aria-expanded={listOpen} onClick={() => setPanel(listOpen ? null : 'tabs')}>
            <ChevronDown size={16} />
          </button>
        )}
      </div>

      {listOpen && <TabList tabs={tabs} onClose={() => setPanel(null)} />}
      {tabMenu && <ContextMenu x={tabMenu.x} y={tabMenu.y} items={tabMenuItems(tabMenu.tabId)} onClose={() => setTabMenu(null)} />}
    </>
  )
}
