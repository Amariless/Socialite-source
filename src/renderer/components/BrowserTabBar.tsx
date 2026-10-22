import { useEffect, useRef, useState } from 'react'
import { Plus, X, ArrowLeft, ArrowRight, RotateCw, Globe, Copy } from 'lucide-react'
import { useStore } from '../state/store'
import type { BrowserNavHandle } from './BrowserWebview'
import ContextMenu, { type ContextMenuItem } from './ContextMenu'

export default function BrowserTabBar({
  activeNav,
  compact
}: {
  activeNav: BrowserNavHandle | null
  // Mientras se ve una red normal, la tira de pestañas se queda visible arriba (solo la
  // fila de pestañas, sin la barra de dirección — no aplica a lo que estás viendo) para
  // que un enlace abierto en una pestaña nunca se sienta "perdido": siempre hay un
  // camino de un clic de vuelta a ella.
  compact?: boolean
}): JSX.Element {
  const tabs = useStore((s) => s.browserTabs)
  const activeId = useStore((s) => s.activeBrowserTabId)
  // La pestaña "seleccionada" solo lo está mientras se ve el panel de navegador; al
  // pasar a una red, ninguna pestaña debe seguir viéndose marcada.
  const inBrowserView = useStore((s) => s.mainView === 'browser')
  const setActiveBrowserTab = useStore((s) => s.setActiveBrowserTab)
  const closeBrowserTab = useStore((s) => s.closeBrowserTab)
  const openNewBrowserTab = useStore((s) => s.openNewBrowserTab)
  const focusAddressToken = useStore((s) => s.focusAddressToken)
  const setContextMenuOpen = useStore((s) => s.setContextMenuOpen)

  const activeTab = tabs.find((t) => t.id === activeId) ?? null
  // "about:blank" es la URL interna de una pestaña nueva en blanco — no tiene sentido
  // mostrársela al usuario, la barra de dirección se ve simplemente vacía (como en
  // cualquier navegador real con una pestaña nueva).
  const displayUrl = (url: string | undefined): string => (!url || url === 'about:blank' ? '' : url)
  const [addressValue, setAddressValue] = useState(displayUrl(activeTab?.url))
  const addressInputRef = useRef<HTMLInputElement | null>(null)
  const [tabMenu, setTabMenu] = useState<{ x: number; y: number; tabId: string; url: string } | null>(null)

  useEffect(() => {
    setAddressValue(displayUrl(activeTab?.url))
  }, [activeTab?.id, activeTab?.url])

  // El atajo Ctrl+L pide el foco incrementando focusAddressToken — lo escuchamos aquí
  // porque somos quienes tenemos la referencia real al input.
  useEffect(() => {
    if (focusAddressToken > 0) addressInputRef.current?.focus()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusAddressToken])

  useEffect(() => {
    setContextMenuOpen(tabMenu !== null)
  }, [tabMenu, setContextMenuOpen])

  function submitAddress(): void {
    if (!activeTab) return
    activeNav?.goTo(addressValue)
  }

  function tabMenuItems(tabId: string, url: string): ContextMenuItem[] {
    return [
      { label: 'Duplicar pestaña', icon: Copy, onClick: () => openNewBrowserTab(url) },
      { label: 'Cerrar pestaña', icon: X, danger: true, separatorBefore: true, onClick: () => closeBrowserTab(tabId) }
    ]
  }

  return (
    <div>
      <div className="browser-tab-strip">
        {tabs.map((tab) => {
          const tabLabel = tab.loading ? 'Cargando…' : tab.title || 'Nueva pestaña'
          return (
            <div
              key={tab.id}
              className={`browser-tab${inBrowserView && tab.id === activeId ? ' active' : ''}`}
              role="button"
              tabIndex={0}
              aria-label={`Pestaña: ${tabLabel}`}
              aria-pressed={inBrowserView && tab.id === activeId}
              onClick={() => setActiveBrowserTab(tab.id)}
              onKeyDown={(e) => {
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
                setTabMenu({ x: e.clientX, y: e.clientY, tabId: tab.id, url: tab.url })
              }}
            >
              {tab.favicon ? <img src={tab.favicon} className="browser-tab-favicon" alt="" /> : <Globe size={13} />}
              <span className="browser-tab-title">{tabLabel}</span>
              <button
                className="browser-tab-close"
                aria-label={`Cerrar pestaña ${tabLabel}`}
                onClick={(e) => {
                  e.stopPropagation()
                  closeBrowserTab(tab.id)
                }}
              >
                <X size={12} />
              </button>
            </div>
          )
        })}
        <button className="browser-tab-new" title="Nueva pestaña" aria-label="Nueva pestaña" onClick={() => openNewBrowserTab()}>
          <Plus size={15} />
        </button>
      </div>

      {!compact && (
        <div className="browser-address-bar">
          <button className="toolbar-icon-btn" title="Atrás" aria-label="Atrás" disabled={!activeNav?.canGoBack} onClick={() => activeNav?.back()}>
            <ArrowLeft size={15} />
          </button>
          <button className="toolbar-icon-btn" title="Adelante" aria-label="Adelante" disabled={!activeNav?.canGoForward} onClick={() => activeNav?.forward()}>
            <ArrowRight size={15} />
          </button>
          <button className="toolbar-icon-btn" title="Recargar" aria-label="Recargar" onClick={() => activeNav?.reload()}>
            <RotateCw size={14} />
          </button>
          <input
            ref={addressInputRef}
            className="browser-address-input"
            aria-label="Buscar con Google o escribir una URL"
            value={addressValue}
            onChange={(e) => setAddressValue(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && submitAddress()}
            onFocus={(e) => e.target.select()}
            placeholder="Buscar con Google o escribir una URL"
          />
        </div>
      )}

      {tabMenu && <ContextMenu x={tabMenu.x} y={tabMenu.y} items={tabMenuItems(tabMenu.tabId, tabMenu.url)} onClose={() => setTabMenu(null)} />}
    </div>
  )
}
