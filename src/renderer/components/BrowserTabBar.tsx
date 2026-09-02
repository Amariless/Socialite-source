import { useEffect, useState } from 'react'
import { Plus, X, ArrowLeft, ArrowRight, RotateCw, Globe } from 'lucide-react'
import { useStore } from '../state/store'
import type { BrowserNavHandle } from './BrowserWebview'

export default function BrowserTabBar({ activeNav }: { activeNav: BrowserNavHandle | null }): JSX.Element {
  const tabs = useStore((s) => s.browserTabs)
  const activeId = useStore((s) => s.activeBrowserTabId)
  const setActiveBrowserTab = useStore((s) => s.setActiveBrowserTab)
  const closeBrowserTab = useStore((s) => s.closeBrowserTab)
  const openNewBrowserTab = useStore((s) => s.openNewBrowserTab)

  const activeTab = tabs.find((t) => t.id === activeId) ?? null
  const [addressValue, setAddressValue] = useState(activeTab?.url ?? '')

  useEffect(() => {
    setAddressValue(activeTab?.url ?? '')
  }, [activeTab?.id, activeTab?.url])

  function submitAddress(): void {
    if (!activeTab) return
    activeNav?.goTo(addressValue)
  }

  return (
    <div>
      <div className="browser-tab-strip">
        {tabs.map((tab) => (
          <div key={tab.id} className={`browser-tab${tab.id === activeId ? ' active' : ''}`} onClick={() => setActiveBrowserTab(tab.id)}>
            {tab.favicon ? <img src={tab.favicon} className="browser-tab-favicon" alt="" /> : <Globe size={13} />}
            <span className="browser-tab-title">{tab.loading ? 'Cargando…' : tab.title || 'Nueva pestaña'}</span>
            <button
              className="browser-tab-close"
              onClick={(e) => {
                e.stopPropagation()
                closeBrowserTab(tab.id)
              }}
            >
              <X size={12} />
            </button>
          </div>
        ))}
        <button className="browser-tab-new" title="Nueva pestaña" onClick={() => openNewBrowserTab()}>
          <Plus size={15} />
        </button>
      </div>

      <div className="browser-address-bar">
        <button className="toolbar-icon-btn" disabled={!activeNav?.canGoBack} onClick={() => activeNav?.back()}>
          <ArrowLeft size={15} />
        </button>
        <button className="toolbar-icon-btn" disabled={!activeNav?.canGoForward} onClick={() => activeNav?.forward()}>
          <ArrowRight size={15} />
        </button>
        <button className="toolbar-icon-btn" onClick={() => activeNav?.reload()}>
          <RotateCw size={14} />
        </button>
        <input
          className="browser-address-input"
          value={addressValue}
          onChange={(e) => setAddressValue(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && submitAddress()}
          placeholder="Buscar con Google o escribir una URL"
        />
      </div>
    </div>
  )
}
