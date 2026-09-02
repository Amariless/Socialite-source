import { useEffect, useRef, useState } from 'react'
import { RotateCw, ExternalLink, Bell, BellOff } from 'lucide-react'
import { useStore, useActiveProfile } from '../state/store'
import { getCatalogEntry } from '../../shared/catalog'
import ServiceWebview from './ServiceWebview'
import NativeViewSlot from './NativeViewSlot'
import BrowserWebview, { type BrowserNavHandle } from './BrowserWebview'
import BrowserTabBar from './BrowserTabBar'
import EmptyState from './EmptyState'

export default function MainArea(): JSX.Element {
  const profile = useActiveProfile()
  const activeInstanceId = useStore((s) => s.activeInstanceId)
  const setUnread = useStore((s) => s.setUnread)
  const mainView = useStore((s) => s.mainView)
  const browserTabs = useStore((s) => s.browserTabs)
  const activeBrowserTabId = useStore((s) => s.activeBrowserTabId)
  const updateBrowserTab = useStore((s) => s.updateBrowserTab)

  const [everOpened, setEverOpened] = useState<Set<string>>(new Set())
  const [preloadUrl, setPreloadUrl] = useState<string | null>(null)
  const reloadFns = useRef<Map<string, () => void>>(new Map())
  const browserNavHandles = useRef<Map<string, BrowserNavHandle>>(new Map())
  const [, forceRerender] = useState(0)

  useEffect(() => {
    window.socialite.getWebviewPreloadPath().then(setPreloadUrl)
  }, [])

  useEffect(() => {
    if (activeInstanceId) {
      setEverOpened((prev) => (prev.has(activeInstanceId) ? prev : new Set(prev).add(activeInstanceId)))
    }
  }, [activeInstanceId])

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
        <div className="service-toolbar">
          <div className="toolbar-title">{activeEntry ? activeInstance?.customName || activeEntry.name : 'Socialite'}</div>
          {activeInstance && activeEntry && (
            <>
              <button
                className="toolbar-icon-btn"
                title={activeInstance.notificationsEnabled ? 'Silenciar' : 'Activar notificaciones'}
                onClick={() =>
                  window.socialite.updateService(profile.id, activeInstance.instanceId, { notificationsEnabled: !activeInstance.notificationsEnabled })
                }
              >
                {activeInstance.notificationsEnabled ? <Bell size={15} /> : <BellOff size={15} />}
              </button>
              <button className="toolbar-icon-btn" title="Abrir en el navegador" onClick={() => window.socialite.openExternal(activeEntry.url)}>
                <ExternalLink size={15} />
              </button>
              <button className="toolbar-icon-btn" title="Recargar" onClick={() => reloadFns.current.get(activeInstance.instanceId)?.()}>
                <RotateCw size={15} />
              </button>
            </>
          )}
        </div>
      )}

      <div className="webview-stack">
        {!isBrowserView && !activeInstanceId && <EmptyState kind="no-service" />}
        {preloadUrl &&
          profile.services
            .filter((s) => everOpened.has(s.instanceId))
            .map((instance) => {
              const entry = getCatalogEntry(instance.catalogId)
              if (!entry) return null
              const isVisible = !isBrowserView && instance.instanceId === activeInstanceId
              const onUnread = (count: number): void => {
                setUnread(instance.instanceId, count)
                window.socialite.reportUnread(instance.instanceId, count)
              }
              if (entry.embedMode === 'native') {
                return (
                  <NativeViewSlot
                    key={instance.instanceId}
                    profileId={profile.id}
                    instance={instance}
                    entry={entry}
                    visible={isVisible}
                    onUnread={onUnread}
                    registerReload={(id, fn) => reloadFns.current.set(id, fn)}
                  />
                )
              }
              return (
                <ServiceWebview
                  key={instance.instanceId}
                  profileId={profile.id}
                  instance={instance}
                  entry={entry}
                  preloadUrl={preloadUrl}
                  visible={isVisible}
                  onUnread={onUnread}
                  registerReload={(id, fn) => reloadFns.current.set(id, fn)}
                />
              )
            })}

        {browserTabs.map((tab) => (
          <BrowserWebview
            key={tab.id}
            profileId={profile.id}
            tab={tab}
            visible={isBrowserView && tab.id === activeBrowserTabId}
            onUpdate={(patch) => updateBrowserTab(tab.id, patch)}
            registerNav={(id, handle) => {
              browserNavHandles.current.set(id, handle)
              forceRerender((n) => n + 1)
            }}
          />
        ))}
      </div>
    </div>
  )
}
