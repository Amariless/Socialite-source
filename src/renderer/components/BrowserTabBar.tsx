import { useEffect, useRef, useState } from 'react'
import { Plus, X, ArrowLeft, ArrowRight, RotateCw, Globe, Copy } from 'lucide-react'
import { useStore } from '../state/store'
import type { BrowserNavHandle } from './BrowserWebview'
import ContextMenu, { type ContextMenuItem } from './ContextMenu'
import { useT } from '../lib/i18n'

// Último token de foco ya atendido. Es de módulo (no de componente) porque esta barra se
// vuelve a montar al cambiar entre una red y el navegador: sin esto, un token viejo
// robaría el foco cada vez que se volviera a montar.
let handledFocusToken = 0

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
  const t = useT()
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
  const refocusOnLoad = useRef(false)
  useEffect(() => {
    if (focusAddressToken <= handledFocusToken) return
    const input = addressInputRef.current
    if (!input) return // barra compacta (sin input): el token se atiende al mostrar el navegador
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
  }, [focusAddressToken, compact])

  useEffect(() => {
    if (!refocusOnLoad.current || !activeTab || activeTab.loading) return
    refocusOnLoad.current = false
    if (!activeTab.url || activeTab.url === 'about:blank') addressInputRef.current?.focus()
  }, [activeTab?.loading, activeTab?.url])

  useEffect(() => {
    setContextMenuOpen(tabMenu !== null)
  }, [tabMenu, setContextMenuOpen])

  function submitAddress(): void {
    if (!activeTab) return
    activeNav?.goTo(addressValue)
    // Como en cualquier navegador: tras buscar, el cursor deja la barra y pasa a la página.
    refocusOnLoad.current = false
    addressInputRef.current?.blur()
    activeNav?.focus()
  }

  function tabMenuItems(tabId: string, url: string): ContextMenuItem[] {
    return [
      { label: t('tab.duplicate'), icon: Copy, onClick: () => openNewBrowserTab(url) },
      { label: t('tab.close'), icon: X, danger: true, separatorBefore: true, onClick: () => closeBrowserTab(tabId) }
    ]
  }

  return (
    <div>
      <div className="browser-tab-strip">
        {tabs.map((tab) => {
          const tabLabel = tab.loading ? t('tab.loading') : tab.title || t('tab.new')
          return (
            <div
              key={tab.id}
              className={`browser-tab${inBrowserView && tab.id === activeId ? ' active' : ''}${tab.closing ? ' closing' : ''}${Date.now() - tab.createdAt < 250 ? ' entering' : ''}`}
              role="button"
              tabIndex={0}
              aria-label={t('tab.aria', { label: tabLabel })}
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
                aria-label={t('tab.closeNamed', { label: tabLabel })}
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
        <button className="browser-tab-new" title={t('tab.new')} aria-label={t('tab.new')} onClick={() => openNewBrowserTab()}>
          <Plus size={15} />
        </button>
      </div>

      {!compact && (
        <div className="browser-address-bar">
          <button className="toolbar-icon-btn" title={t('common.back')} aria-label={t('common.back')} disabled={!activeNav?.canGoBack} onClick={() => activeNav?.back()}>
            <ArrowLeft size={15} />
          </button>
          <button className="toolbar-icon-btn" title={t('common.forward')} aria-label={t('common.forward')} disabled={!activeNav?.canGoForward} onClick={() => activeNav?.forward()}>
            <ArrowRight size={15} />
          </button>
          <button className="toolbar-icon-btn" title={t('common.reload')} aria-label={t('common.reload')} onClick={() => activeNav?.reload()}>
            <RotateCw size={14} />
          </button>
          <input
            ref={addressInputRef}
            className="browser-address-input"
            aria-label={t('tab.address')}
            value={addressValue}
            onChange={(e) => setAddressValue(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && submitAddress()}
            onFocus={(e) => e.target.select()}
            placeholder={t('tab.address')}
          />
        </div>
      )}

      {tabMenu && <ContextMenu x={tabMenu.x} y={tabMenu.y} items={tabMenuItems(tabMenu.tabId, tabMenu.url)} onClose={() => setTabMenu(null)} />}
    </div>
  )
}
