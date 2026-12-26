import { useCallback, useEffect, useRef, useState } from 'react'
import { RotateCw, ExternalLink, Bell, BellOff, LogIn } from 'lucide-react'
import { useStore, useActiveProfile, activeProfile, profileTabs, zoomKey } from '../state/store'
import ZoomControl from './ZoomControl'
import { getCatalogEntry } from '../../shared/catalog'
import ServiceWebview from './ServiceWebview'
import NativeViewSlot from './NativeViewSlot'
import BrowserWebview, { type BrowserNavHandle } from './BrowserWebview'
import InternalPage from './InternalPage'
import BrowserAddressBar from './BrowserAddressBar'
import BookmarksBar from './BookmarksBar'
import HomeScreen from './HomeScreen'
import ServiceIcon from './ServiceIcon'
import EmptyState from './EmptyState'
import PageTools from './PageTools'
import LinkPreview from './LinkPreview'
import { displayOrder } from '../../shared/groups'
import { navigateHistory } from '../lib/webview'
import { toggleBookmark, tabNav } from '../lib/browser'
import { useHibernation } from '../hooks/useHibernation'
import { useT } from '../lib/i18n'
import { isPrivateWindow } from '../lib/privateWindow'

export default function MainArea(): JSX.Element {
  const t = useT()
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
  const [, forceRerender] = useState(0)

  // Callbacks estables (no se recrean en cada render) para que las redes y pestañas,
  // que están memoizadas, no se vuelvan a renderizar cuando cambia algo ajeno a ellas.
  const handleUnread = useCallback(
    (instanceId: string, count: number): void => {
      setUnread(instanceId, count)
      if (!isPrivateWindow) window.socialite.reportUnread(instanceId, count)
    },
    [setUnread]
  )
  const registerReload = useCallback((id: string, fn: () => void): void => {
    reloadFns.current.set(id, fn)
  }, [])
  const registerNav = useCallback((id: string, handle: BrowserNavHandle): void => {
    tabNav.set(id, handle)
    forceRerender((n) => n + 1)
  }, [])

  // El manejador de una pestaña cerrada la mantenía entera en memoria: se olvida con ella.
  useEffect(() => {
    const open = new Set(browserTabs.filter((tab) => !tab.closing).map((tab) => tab.id))
    for (const id of tabNav.keys()) if (!open.has(id)) tabNav.delete(id)
  }, [browserTabs])

  useEffect(() => {
    window.socialite.getWebviewPreloadPath().then(setPreloadUrl)
  }, [])

  // El proceso principal solo intercepta Ctrl+D, Ctrl+P y compañía mientras se ve el
  // navegador (en las redes se los deja a la web).
  useEffect(() => {
    window.socialite.setBrowserViewActive(mainView === 'browser')
  }, [mainView])

  // Atajos de navegador (Ctrl+T, Ctrl+W...) — funcionan igual con el foco en la propia
  // app que dentro de cualquier red o pestaña (ver main/index.ts). Se registra una sola
  // vez; para no quedar con datos viejos "atrapados" en el closure, cada acción relee el
  // estado actual del store en el momento en que de verdad ocurre, en vez de capturarlo
  // por adelantado.
  useEffect(() => {
    function runShortcut(action: string): void {
      const s = useStore.getState()
      const tabs = profileTabs(s.browserTabs, activeProfile(s.state)?.id ?? '')
      const activeTabId = s.activeBrowserTabId
      const inBrowser = s.mainView === 'browser'
      const serviceMatch = /^service-(\d)$/.exec(action)
      if (serviceMatch) {
        const list = displayOrder(activeProfile(s.state)?.services ?? [])
        const target = list[Number(serviceMatch[1]) - 1]
        if (target) s.setActiveInstance(target.instanceId)
        return
      }
      switch (action) {
        case 'always-on-top':
          void window.socialite.updateSettings({ alwaysOnTop: !s.state.settings.alwaysOnTop })
          break
        case 'new-tab':
          s.openNewBrowserTab()
          break
        case 'reopen-tab':
          s.reopenClosedTab()
          break
        case 'close-tab':
          // Con los ajustes delante, Ctrl+W los cierra a ellos, no lo que tapan.
          if (s.settingsOpen) {
            s.openSettings(false)
          } else if (inBrowser && activeTabId) {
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
            const list = displayOrder(profile?.services ?? [])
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
        case 'hard-reload':
          if (inBrowser && activeTabId) tabNav.get(activeTabId)?.hardReload()
          break
        case 'private-tab':
          s.openPrivateWindow()
          break
        case 'bookmark':
          toggleBookmark(s.browserTabs.find((x) => x.id === activeTabId))
          break
        case 'bookmarks-manager':
          s.setPanel('bookmarks')
          break
        case 'history':
          s.setPanel('history')
          break
        case 'tab-list':
          s.setPanel(s.panel === 'tabs' ? null : 'tabs')
          break
        case 'downloads':
          s.setPanel(s.panel === 'downloads' ? null : 'downloads')
          break
        case 'print':
          if (activeTabId) tabNav.get(activeTabId)?.print()
          break
        case 'reload':
          if (inBrowser && activeTabId) tabNav.get(activeTabId)?.reload()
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
        <div className="content-card">
          <EmptyState />
        </div>
      </div>
    )
  }

  const activeInstance = profile.services.find((s) => s.instanceId === activeInstanceId)
  const activeEntry = activeInstance ? getCatalogEntry(activeInstance.catalogId) : null
  const isBrowserView = mainView === 'browser'

  const activeNav = activeBrowserTabId ? tabNav.get(activeBrowserTabId) ?? null : null

  return (
    <div className="main-area">
      <div className="content-card">
      {isBrowserView && (
        <>
          <BrowserAddressBar activeNav={activeNav} />
          <BookmarksBar activeNav={activeNav} />
        </>
      )}
      {!isBrowserView && activeInstance && activeEntry && (
        <div className="service-toolbar">
          <ServiceIcon key={activeEntry.id} service={activeEntry} size={20} radius={6} />
          <div className="toolbar-title">{activeInstance.customName || activeEntry.name}</div>
          <ZoomControl zoomKey={zoomKey({ instanceId: activeInstance.instanceId })} target={{ instanceId: activeInstance.instanceId }} />
          <button
            className="toolbar-icon-btn"
            title={activeInstance.notificationsEnabled ? t('tool.mute') : t('tool.unmute')}
            aria-label={activeInstance.notificationsEnabled ? t('tool.muteAria') : t('tool.unmuteAria')}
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
              title={t('tool.nativeTitle', { name: activeEntry.name })}
              aria-label={t('tool.nativeAria', { name: activeEntry.name })}
              onClick={() => window.socialite.loginWithExternalBrowser(profile.id, activeEntry.url)}
            >
              <LogIn size={15} />
            </button>
          )}
          <button className="toolbar-icon-btn" title={t('tool.openSystem')} aria-label={t('tool.openSystem')} onClick={() => window.socialite.openExternal(activeEntry.url)}>
            <ExternalLink size={15} />
          </button>
          <button className="toolbar-icon-btn" title={t('common.reload')} aria-label={t('common.reload')} onClick={() => reloadFns.current.get(activeInstance.instanceId)?.()}>
            <RotateCw size={15} />
          </button>
        </div>
      )}

      <div className="webview-stack">
        <PageTools />
        <LinkPreview />
        {!isBrowserView && !activeInstance && <HomeScreen profile={profile} />}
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

        {/* Igual con las pestañas: las de los otros perfiles siguen cargadas, ocultas. */}
        {preloadUrl &&
          browserTabs.filter((tab) => !tab.closing && !tab.page).map((tab) => (
            <BrowserWebview
              key={tab.id}
              profileId={tab.profileId}
              tab={tab}
              preloadUrl={preloadUrl}
              visible={isBrowserView && tab.id === activeBrowserTabId}
              onUpdate={updateBrowserTab}
              registerNav={registerNav}
            />
          ))}

        {browserTabs
          .filter((tab) => !tab.closing && tab.page)
          .map((tab) => (
            <InternalPage key={tab.id} tab={tab} visible={isBrowserView && tab.id === activeBrowserTabId} registerNav={registerNav} />
          ))}
      </div>
      </div>
    </div>
  )
}
