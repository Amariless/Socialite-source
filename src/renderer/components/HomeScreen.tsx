import { useMemo } from 'react'
import { Plus, ArrowRight } from 'lucide-react'
import { useStore, profileTabs, openInstance } from '../state/store'
import { getCatalogEntry } from '../../shared/catalog'
import type { CatalogService, Profile, ServiceInstance } from '../../shared/types'
import { hostOf } from '../../shared/browser'
import { ProfileIcon } from '../profileIcons'
import ServiceIcon from './ServiceIcon'
import Favicon from './Favicon'
import { useT, profileLabel } from '../lib/i18n'
import { displayOrder } from '../../shared/groups'
import { effectiveCombos } from '../../shared/shortcuts'

const MAX_TABS = 5
const MAX_RECENT = 6

interface Network {
  profile: Profile
  instance: ServiceInstance
  entry: CatalogService
  name: string
}

// Lo que se ve sin ninguna red elegida: primero lo que está sin leer (de todos los
// perfiles), luego las redes y pestañas por las que andabas.
export default function HomeScreen({ profile }: { profile: Profile }): JSX.Element {
  const t = useT()
  const profiles = useStore((s) => s.state.profiles)
  const unread = useStore((s) => s.unread)
  const shortcuts = useStore((s) => s.state.settings.shortcuts)
  const newTabCombo = effectiveCombos('new-tab', shortcuts)[0]
  const everOpened = useStore((s) => s.everOpened)
  const recentIds = useStore((s) => s.recentInstances)
  const allTabs = useStore((s) => s.browserTabs)
  const setActiveBrowserTab = useStore((s) => s.setActiveBrowserTab)
  const openNewBrowserTab = useStore((s) => s.openNewBrowserTab)
  const openAddService = useStore((s) => s.openAddService)
  const tabs = useMemo(() => profileTabs(allTabs, profile.id), [allTabs, profile.id])

  const networks = useMemo<Network[]>(
    () =>
      profiles.flatMap((p) =>
        displayOrder(p.services)
          .flatMap((instance) => {
            const entry = getCatalogEntry(instance.catalogId)
            return entry ? [{ profile: p, instance, entry, name: instance.customName || entry.name }] : []
          })
      ),
    [profiles]
  )
  const mine = networks.filter((n) => n.profile.id === profile.id)
  const pending = networks.filter((n) => (unread[n.instance.instanceId] ?? 0) > 0).sort((a, b) => unread[b.instance.instanceId] - unread[a.instance.instanceId])
  const total = pending.reduce((sum, n) => sum + unread[n.instance.instanceId], 0)
  // Solo una red cargada cuenta sus avisos: sin decirlo, "todo al día" sería mentira.
  const unloaded = networks.filter((n) => !everOpened.has(n.instance.instanceId) && n.instance.notificationsEnabled && n.entry.notifSupport !== 'none').length

  const recent = recentIds.flatMap((id) => mine.find((n) => n.instance.instanceId === id) ?? []).slice(0, MAX_RECENT)
  const last = recent[0]
  const shown = last ? recent : mine

  const title = total > 0 ? t('home.unreadTitle', { count: total }) : mine.length > 0 && unloaded === 0 ? t('home.clear') : profileLabel(profile, t)
  // El total puede venir de otros perfiles: entonces no se firma con el nombre de este.
  const elsewhere = pending.some((n) => n.profile.id !== profile.id)
  const subtitle = mine.length === 0 ? t('empty.emptyProfile.desc') : elsewhere ? t('home.allProfiles') : title !== profileLabel(profile, t) ? profileLabel(profile, t) : null

  return (
    <div className="home">
      <div className="home-content">
        <header className="home-header">
          <span className="home-profile-icon">
            <ProfileIcon name={profile.icon} size={24} color="var(--profile-accent)" />
          </span>
          <div className="home-heading">
            <h1>{title}</h1>
            {subtitle && <p>{subtitle}</p>}
          </div>
        </header>

        {pending.length > 0 && (
          <section className="home-section">
            <h2>{t('home.pending')}</h2>
            {pending.map((n) => {
              const count = unread[n.instance.instanceId]
              return (
                <button key={n.instance.instanceId} className="home-row" aria-label={t('sb.unreadAria', { name: n.name, count })} onClick={() => void openInstance(n.profile.id, n.instance.instanceId)}>
                  <ServiceIcon service={n.entry} size={28} />
                  <span className="home-row-title">{n.name}</span>
                  {profiles.length > 1 && (
                    <span className="home-row-note">
                      <ProfileIcon name={n.profile.icon} size={13} color={n.profile.color} />
                      {profileLabel(n.profile, t)}
                    </span>
                  )}
                  <span className="home-count">{count > 99 ? '99+' : count}</span>
                </button>
              )
            })}
          </section>
        )}

        <div className="home-actions">
          {last && (
            <button className="btn btn-primary" onClick={() => void openInstance(profile.id, last.instance.instanceId)}>
              {t('home.continue', { name: last.name })} <ArrowRight size={15} />
            </button>
          )}
          <button className="btn btn-secondary" onClick={() => openNewBrowserTab()}>
            <Plus size={15} /> {t('tab.new')} {newTabCombo && <kbd>{newTabCombo.replace(/\+(?=.)/g, ' ')}</kbd>}
          </button>
        </div>

        <section className="home-section">
          {mine.length > 0 && <h2>{t(last ? 'home.recent' : 'home.networks')}</h2>}
          <div className="home-grid">
            {shown.map((n) => {
              const count = unread[n.instance.instanceId] ?? 0
              return (
                <button key={n.instance.instanceId} className={`home-tile${everOpened.has(n.instance.instanceId) ? '' : ' asleep'}`} aria-label={count > 0 ? t('sb.unreadAria', { name: n.name, count }) : everOpened.has(n.instance.instanceId) ? n.name : t('sb.asleep', { name: n.name })} onClick={() => void openInstance(profile.id, n.instance.instanceId)}>
                  <span className="home-tile-icon">
                    <ServiceIcon service={n.entry} size={40} />
                    {count > 0 && <span className="home-badge">{count > 99 ? '99+' : count}</span>}
                  </span>
                  <span className="home-tile-label">{n.name}</span>
                </button>
              )
            })}
            <button className="home-tile home-tile-add" onClick={() => openAddService(true)}>
              <span className="home-tile-icon">
                <Plus size={20} />
              </span>
              <span className="home-tile-label">{t('sb.add')}</span>
            </button>
          </div>
        </section>

        {tabs.length > 0 && (
          <section className="home-section">
            <h2>{t('home.tabs')}</h2>
            {tabs.slice(-MAX_TABS).reverse().map((tab) => {
              const blank = !tab.url || tab.url === 'about:blank'
              return (
                <button key={tab.id} className="home-row" onClick={() => setActiveBrowserTab(tab.id)}>
                  <Favicon src={tab.favicon} size={16} />
                  <span className="home-row-title">{blank ? t('tab.new') : tab.title || hostOf(tab.url)}</span>
                  {!blank && <span className="home-row-note">{hostOf(tab.url)}</span>}
                </button>
              )
            })}
          </section>
        )}

        {unloaded > 0 && mine.length > 0 && <p className="home-hint">{unloaded === 1 ? t('home.unloaded1') : t('home.unloaded', { n: unloaded })}</p>}
      </div>
    </div>
  )
}
