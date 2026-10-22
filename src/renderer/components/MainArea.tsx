import { useCallback, useEffect, useRef, useState } from 'react'
import { RotateCw, ExternalLink, Bell, BellOff, LogIn } from 'lucide-react'
import { useStore, useActiveProfile, activeProfile } from '../state/store'
import { getCatalogEntry } from '../../shared/catalog'
import ServiceWebview from './ServiceWebview'
import NativeViewSlot from './NativeViewSlot'
import BrowserWebview, { type BrowserNavHandle } from './BrowserWebview'
import BrowserTabBar from './BrowserTabBar'
import EmptyState from './EmptyState'
import PageTools from './PageTools'
import { navigateHistory } from '../lib/webview'
import { useHibernation } from '../hooks/useHibernation'

export default function MainArea(): JSX.Element {
  const profile = useActiveProfile()
  useHibernation()
  const allProfiles = useStore((s) => s.state.profiles)
  const activeInstanceId = useStore((s) => s.activeInstanceId)
  const everOpened = useStore((s) => s.everOpened)
  const setUnread = useStore((s) => s.setUnread)
  const mainView = useStore((s) => s.mainView)
  const browserTabs = useStore((s) => s.browserTabs)
  const activeBrowserTabId = useStore((s) => s.activeBrowserTabId)
  const updateBrowserTab = useStore((s) => s.updateBrowserTab)

  const [preloadUrl, setPreloadUrl] = useState<string | null>(null)
  const reloadFns = useRef<Map<string, () => void>>(new Map())
  const browserNavHandles = useRef<Map<string, BrowserNavHandle>>(new Map())
  const [, forceRerender] = useState(0)

  // Callbacks estables (no se recrean en cada render) para que las redes y pestañas,
  // que están memoizadas, no se vuelvan a renderizar cuando cambia algo ajeno a ellas.
  const handleUnread = useCallback(
    (instanceId: string, count: number): void => {
      setUnread(instanceId, count)
      window.socialite.reportUnread(instanceId, count)
    },
    [setUnread]
  )
  const registerReload = useCallback((id: string, fn: () => void): void => {
    reloadFns.current.set(id, fn)
  }, [])
  const registerNav = useCallback((id: string, handle: BrowserNavHandle): void => {
    browserNavHandles.current.set(id, handle)
    forceRerender((n) => n + 1)
  }, [])

  useEffect(() => {
    window.socialite.getWebviewPreloadPath().then(setPreloadUrl)
  }, [])

  // Atajos de navegador (Ctrl+T, Ctrl+W...) — funcionan igual con el foco en la propia
  // app que dentro de cualquier red o pestaña (ver main/index.ts). Se registra una sola
  // vez; para no quedar con datos viejos "atrapados" en el closure, cada acción relee el
  // estado actual del store en el momento en que de verdad ocurre, en vez de capturarlo
  // por adelantado.
  useEffect(() => {
    function runShortcut(action: string): void {
      const s = useStore.getState()
      const tabs = s.browserTabs
      const activeTabId = s.activeBrowserTabId
      const inBrowser = s.mainView === 'browser'
      const serviceMatch = /^service-(\d)$/.exec(action)
      if (serviceMatch) {
        const list = [...(activeProfile(s.state)?.services ?? [])].sort((a, b) => a.order - b.order)
        const target = list[Number(serviceMatch[1]) - 1]
        if (target) s.setActiveInstance(target.instanceId)
        return
      }
      switch (action) {
        case 'new-tab':
          s.openNewBrowserTab()
          break
        case 'reopen-tab':
          s.reopenClosedTab()
          break
        case 'close-tab':
          if (inBrowser && activeTabId) {
            s.closeBrowserTab(activeTabId)
          } else if (s.activeInstanceId) {
            // No es una pestaña cerrable de verdad (vive fija en la barra lateral), pero
            // Ctrl+W la trata igual que si lo fuera: mata su proceso (deja de estar
            // "abierta", se descarga de memoria) y salta a la ÚLTIMA red que se estaba
            // usando antes que ella (no "la siguiente de la lista") — ver closeService en
            // el store. Si no queda ninguna otra abierta, a la pantalla de "elige una red".
            reloadFns.current.delete(s.activeInstanceId)
            s.closeService(s.activeInstanceId)
          }
          break
        case 'next-tab':
        case 'prev-tab': {
          if (!inBrowser) {
            // Fuera del navegador, Ctrl+Tab cicla entre las redes del perfil activo.
            const profile = activeProfile(s.state)
            const list = [...(profile?.services ?? [])].sort((a, b) => a.order - b.order)
            if (list.length < 2) break
            const cur = list.findIndex((x) => x.instanceId === s.activeInstanceId)
            const delta = action === 'next-tab' ? 1 : -1
            s.setActiveInstance(list[(cur + delta + list.length) % list.length].instanceId)
            break
          }
          if (tabs.length < 2) break
          const idx = tabs.findIndex((t) => t.id === activeTabId)
          const delta = action === 'next-tab' ? 1 : -1
          const next = tabs[(idx + delta + tabs.length) % tabs.length]
          s.setActiveBrowserTab(next.id)
          break
        }
        case 'focus-address':
          if (!inBrowser) {
            if (tabs.length === 0) s.openNewBrowserTab()
            else s.setActiveBrowserTab(activeTabId ?? tabs[0].id)
          }
          s.focusAddressBar()
          break
        case 'find':
        case 'zoom-in':
        case 'zoom-out':
        case 'zoom-reset':
          window.dispatchEvent(new CustomEvent('socialite:page-action', { detail: action }))
          break
        case 'back':
        case 'forward':
          navigateHistory(action)
          break
        case 'reload':
          if (inBrowser && activeTabId) browserNavHandles.current.get(activeTabId)?.reload()
          else if (s.activeInstanceId) reloadFns.current.get(s.activeInstanceId)?.()
          break
      }
    }

    // Todo pasa por el proceso principal (ver main/index.ts): intercepta la tecla ANTES
    // de que llegue al DOM, tanto si el foco está en la propia app como dentro de
    // cualquier <webview>, y nos la reenvía por IPC — así hay un solo camino y un solo
    // lugar con la lista de combinaciones, sin dos listeners que puedan desincronizarse.
    return window.socialite.onShortcut(runShortcut)
  }, [])

  if (!profile) {
    return (
      <div className="main-area">
        <EmptyState kind="no-profile" />
      </div>
    )
  }

  const activeInstance = profile.services.find((s) => s.instanceId === activeInstanceId)
  const activeEntry = activeInstance ? getCatalogEntry(activeInstance.catalogId) : null
  const isBrowserView = mainView === 'browser'

  return (
    <div className="main-area">
      {isBrowserView ? (
        <BrowserTabBar activeNav={activeBrowserTabId ? browserNavHandles.current.get(activeBrowserTabId) ?? null : null} />
      ) : (
        <>
          <BrowserTabBar activeNav={null} compact />
          <div className="service-toolbar">
            <div className="toolbar-title">{activeEntry ? activeInstance?.customName || activeEntry.name : 'Socialite'}</div>
            {activeInstance && activeEntry && (
              <>
                <button
                  className="toolbar-icon-btn"
                  title={activeInstance.notificationsEnabled ? 'Silenciar' : 'Activar notificaciones'}
                  aria-label={activeInstance.notificationsEnabled ? 'Silenciar notificaciones' : 'Activar notificaciones'}
                  aria-pressed={activeInstance.notificationsEnabled}
                  onClick={() =>
                    window.socialite.updateService(profile.id, activeInstance.instanceId, { notificationsEnabled: !activeInstance.notificationsEnabled })
                  }
                >
                  {activeInstance.notificationsEnabled ? <Bell size={15} /> : <BellOff size={15} />}
                </button>
                {activeEntry.embedMode === 'native' && (
                  <button
                    className="toolbar-icon-btn"
                    title={`Abrir ${activeEntry.name} en ventana dedicada (recomendado — Google/Microsoft bloquean el login aquí dentro; esa ventana sí funciona completo, es un navegador real)`}
                    aria-label={`Abrir ${activeEntry.name} en ventana dedicada de un navegador real`}
                    onClick={() => window.socialite.loginWithExternalBrowser(profile.id, activeEntry.url)}
                  >
                    <LogIn size={15} />
                  </button>
                )}
                <button className="toolbar-icon-btn" title="Abrir en el navegador del sistema" aria-label="Abrir en el navegador del sistema" onClick={() => window.socialite.openExternal(activeEntry.url)}>
                  <ExternalLink size={15} />
                </button>
                <button className="toolbar-icon-btn" title="Recargar" aria-label="Recargar" onClick={() => reloadFns.current.get(activeInstance.instanceId)?.()}>
                  <RotateCw size={15} />
                </button>
              </>
            )}
          </div>
        </>
      )}

      <div className="webview-stack">
        <PageTools />
        {!isBrowserView && !activeInstanceId && (
          <EmptyState kind={profile.services.length === 0 ? 'no-service' : 'no-selection'} />
        )}
        {/* Las redes abiertas de TODOS los perfiles siguen cargadas (solo se oculta lo que
            no se ve), así WhatsApp y compañía no se desconectan ni se recargan al cambiar de
            perfil y las notificaciones siguen llegando. */}
        {preloadUrl &&
          allProfiles.flatMap((p) =>
            p.services
              .filter((s) => everOpened.has(s.instanceId))
              .map((instance) => {
                const entry = getCatalogEntry(instance.catalogId)
                if (!entry) return null
                const isVisible = !isBrowserView && p.id === profile.id && instance.instanceId === activeInstanceId
                if (entry.embedMode === 'native') {
                  return (
                    <NativeViewSlot
                      key={instance.instanceId}
                      profileId={p.id}
                      instance={instance}
                      entry={entry}
                      visible={isVisible}
                      onUnread={handleUnread}
                      registerReload={registerReload}
                    />
                  )
                }
                return (
                  <ServiceWebview
                    key={instance.instanceId}
                    profileId={p.id}
                    instance={instance}
                    entry={entry}
                    preloadUrl={preloadUrl}
                    visible={isVisible}
                    onUnread={handleUnread}
                    registerReload={registerReload}
                  />
                )
              })
          )}

        {preloadUrl &&
          browserTabs.map((tab) => (
            <BrowserWebview
              key={tab.id}
              profileId={tab.profileId || profile.id}
              tab={tab}
              preloadUrl={preloadUrl}
              visible={isBrowserView && tab.id === activeBrowserTabId}
              onUpdate={updateBrowserTab}
              registerNav={registerNav}
            />
          ))}
      </div>
    </div>
  )
}
