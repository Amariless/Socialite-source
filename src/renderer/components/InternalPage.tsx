import { useEffect } from 'react'
import type { BrowserTab } from '../state/store'
import { useStore } from '../state/store'
import type { BrowserNavHandle } from './BrowserWebview'
import { resolveTyped } from './BrowserWebview'
import HistoryPage from './HistoryPage'

// Pestaña con una página de la propia app (hoy, el historial): no lleva <webview>. Escribir
// una dirección en la barra la convierte en una pestaña normal.
export default function InternalPage({ tab, visible, registerNav }: { tab: BrowserTab; visible: boolean; registerNav: (id: string, handle: BrowserNavHandle) => void }): JSX.Element {
  const updateBrowserTab = useStore((s) => s.updateBrowserTab)

  useEffect(() => {
    const none = (): void => undefined
    registerNav(tab.id, {
      back: none,
      forward: none,
      reload: none,
      hardReload: none,
      stop: none,
      print: () => window.print(),
      focus: none,
      sleep: none,
      goTo: (url) => {
        const target = resolveTyped(url)
        if (target) updateBrowserTab(tab.id, { page: undefined, url: target, loading: true })
      },
      canGoBack: false,
      canGoForward: false
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab.id])

  return (
    <div className="browser-page loaded" style={{ display: visible ? 'block' : 'none' }}>
      {tab.page === 'history' && <HistoryPage profileId={tab.profileId} visible={visible} />}
    </div>
  )
}
