import { useCallback, useEffect, useRef, useState } from 'react'
import { X, Search, LogOut, Settings2, Users, BellRing, Puzzle, ShieldCheck, Info, Plus, Trash2, Download, Upload, FolderInput, RefreshCw, Globe, Keyboard, Gauge, FolderOpen } from 'lucide-react'
import { useStore } from '../state/store'
import { getCatalogEntry } from '../../shared/catalog'
import Switch, { SwitchLabelContext } from './Switch'
import ProfileModal from './ProfileModal'
import DetectExtensionsModal from './DetectExtensionsModal'
import ExtensionItem from './ExtensionItem'
import type { DarkMode, DetectedBrowser, InstalledExtension, Profile, StorageUsage, UpdateStatus } from '../../shared/types'
import { SEARCH_ENGINES, ZOOM_STEPS, isValidSearchTemplate, type SearchEngineId } from '../../shared/browser'
import { LANGUAGES, type LangSetting, type TKey } from '../../shared/i18n'
import { useLang, useT, profileLabel } from '../lib/i18n'
import { formatBytes } from '../lib/format'
import { ProfileIcon } from '../profileIcons'
import { useEscapeClose } from '../hooks/useEscapeClose'
import ServiceIcon from './ServiceIcon'
import ShortcutsTab from './ShortcutsTab'
import PerformanceTab from './PerformanceTab'
import { displayOrder } from '../../shared/groups'
import { SETTINGS_INDEX, SETTINGS_TAB_LABEL, findSettings, type SettingRef, type SettingsTab } from '../lib/settingsIndex'

const TABS: { id: SettingsTab; icon: typeof Settings2 }[] = [
  { id: 'general', icon: Settings2 },
  { id: 'profiles', icon: Users },
  { id: 'notifications', icon: BellRing },
  { id: 'browser', icon: Globe },
  { id: 'shortcuts', icon: Keyboard },
  { id: 'extensions', icon: Puzzle },
  { id: 'performance', icon: Gauge },
  { id: 'privacy', icon: ShieldCheck },
  { id: 'about', icon: Info }
]

const wantedTab = (wanted: string | null): SettingsTab | null => TABS.find((x) => x.id === wanted)?.id ?? null

// Los ajustes ocupan todo el sitio del contenido; el riel, la lista de redes y las
// pestañas siguen a mano, y elegir cualquiera de ellos los cierra.
export default function SettingsView({ onClose }: { onClose: () => void }): JSX.Element {
  useEscapeClose(onClose)
  const t = useT()
  const ref = useRef<HTMLDivElement>(null)
  const wanted = useStore((s) => s.settingsTab)
  const target = useStore((s) => s.settingsTarget)
  const [tab, setTab] = useState<SettingsTab>(() => wantedTab(wanted) ?? 'general')
  const [query, setQuery] = useState('')
  const results = findSettings(t, query)

  // Lo tapado no se puede alcanzar con el teclado, y el foco no se queda en una web.
  useEffect(() => {
    const covered = document.querySelector('.main-area')
    const previous = document.activeElement as HTMLElement | null
    covered?.setAttribute('inert', '')
    ref.current?.focus()
    return () => {
      covered?.removeAttribute('inert')
      previous?.focus?.()
    }
  }, [])

  useEffect(() => {
    const next = wantedTab(wanted)
    if (next) setTab(next)
  }, [wanted, target])

  // Al llegar desde una búsqueda, se lleva a la vista la fila pedida y se marca un momento.
  useEffect(() => {
    if (!target) return
    const row = ref.current?.querySelector<HTMLElement>(`[data-setting="${target}"]`)
    if (!row) return
    // Una fila se centra; una sección entera se lleva arriba para que se vea desde su
    // título. Si crece mientras llegan sus datos (el almacenamiento), se recoloca.
    const block = row.classList.contains('settings-section') ? 'start' : 'center'
    const resize = new ResizeObserver(() => row.scrollIntoView({ block }))
    resize.observe(row)
    row.classList.add('found')
    const timer = setTimeout(() => {
      row.classList.remove('found')
      useStore.setState({ settingsTarget: null })
    }, 1600)
    return () => {
      clearTimeout(timer)
      resize.disconnect()
      row.classList.remove('found')
    }
  }, [tab, target])

  function show(item: SettingRef): void {
    setQuery('')
    setTab(item.tab)
    useStore.setState({ settingsTab: item.tab, settingsTarget: item.label })
  }

  return (
    <div ref={ref} className="settings-view" role="region" aria-labelledby="settings-title" tabIndex={-1}>
      <div className="settings-nav">
        <h2 id="settings-title">{t('set.title')}</h2>
        <label className="settings-search">
          <Search size={14} />
          <input
            spellCheck={false}
            aria-label={t('set.find')}
            placeholder={t('set.find')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && results[0]) show(results[0])
              // El primer Escape borra la búsqueda; el siguiente cierra los ajustes.
              if (e.key === 'Escape' && query) {
                e.stopPropagation()
                setQuery('')
              }
            }}
          />
        </label>
        {query.trim() ? (
          <div className="settings-results">
            {results.length === 0 && <p className="settings-row-desc">{t('set.find.none')}</p>}
            {results.map((item) => (
              <button key={item.label} className="settings-result" onClick={() => show(item)}>
                <span>{t(item.label)}</span>
                <small>{t(SETTINGS_TAB_LABEL[item.tab])}</small>
              </button>
            ))}
          </div>
        ) : (
          <div className="settings-tabs" role="tablist" aria-orientation="vertical">
            {TABS.map((item) => (
              <button
                key={item.id}
                role="tab"
                aria-selected={tab === item.id}
                className={`settings-nav-btn${tab === item.id ? ' active' : ''}`}
                onClick={() => {
                  setTab(item.id)
                  useStore.setState({ settingsTab: item.id, settingsTarget: null })
                }}
              >
                <item.icon size={15} />
                {t(SETTINGS_TAB_LABEL[item.id])}
              </button>
            ))}
          </div>
        )}
      </div>
      <div key={tab} className="settings-panel" role="tabpanel">
        <div className="settings-column">
          {tab === 'general' && <GeneralTab />}
          {tab === 'profiles' && <ProfilesTab />}
          {tab === 'notifications' && <NotificationsTab />}
          {tab === 'browser' && <BrowserSettingsTab />}
          {tab === 'extensions' && <ExtensionsTab />}
          {tab === 'shortcuts' && <ShortcutsTab />}
          {tab === 'performance' && <PerformanceTab />}
          {tab === 'privacy' && <PrivacyTab />}
          {tab === 'about' && <AboutTab />}
        </div>
      </div>
      <button className="toolbar-icon-btn settings-close" onClick={onClose} title={t('common.close')} aria-label={t('common.close')}>
        <X size={16} />
      </button>
    </div>
  )
}

// La clave de traducción de una fila, para que la búsqueda pueda dar con ella.
function useSettingKey(label: string): string | undefined {
  const t = useT()
  return SETTINGS_INDEX.find((s) => t(s.label) === label)?.label
}

function Row({ label, desc, children }: { label: string; desc?: string; children: React.ReactNode }): JSX.Element {
  return (
    <div className="settings-row" data-setting={useSettingKey(label)}>
      <div>
        <div className="settings-row-label">{label}</div>
        {desc && <div className="settings-row-desc">{desc}</div>}
      </div>
      <SwitchLabelContext.Provider value={label}>{children}</SwitchLabelContext.Provider>
    </div>
  )
}

function GeneralTab(): JSX.Element {
  const t = useT()
  const settings = useStore((s) => s.state.settings)

  async function update(patch: Partial<typeof settings>): Promise<void> {
    await window.socialite.updateSettings(patch)
  }

  return (
    <div>
      <h3>{t('set.general.title')}</h3>
      <p className="section-desc">{t('set.general.desc')}</p>

      <Row label={t('set.language')} desc={t('set.language.desc')}>
        <select aria-label={t('set.language')} value={settings.language ?? 'auto'} onChange={(e) => update({ language: e.target.value as LangSetting })}>
          <option value="auto">{t('set.language.auto')}</option>
          {LANGUAGES.map((l) => (
            <option key={l.code} value={l.code}>
              {l.label}
            </option>
          ))}
        </select>
      </Row>

      <Row label={t('set.theme')} desc={t('set.theme.desc')}>
        <select value={settings.theme} onChange={(e) => update({ theme: e.target.value as typeof settings.theme })}>
          <option value="system">{t('set.theme.system')}</option>
          <option value="light">{t('set.theme.light')}</option>
          <option value="dark">{t('set.theme.dark')}</option>
          <option value="colors">{t('set.theme.colors')}</option>
        </select>
      </Row>

      <Row label={t('set.startAtLogin')} desc={t('set.startAtLogin.desc')}>
        <Switch on={settings.startAtLogin} onChange={(v) => update({ startAtLogin: v })} />
      </Row>

      <Row label={t('set.hibernate')} desc={t('set.hibernate.desc')}>
        <select
          className="text-input"
          aria-label={t('set.hibernate')}
          value={settings.hibernateAfterMinutes ?? 30}
          onChange={(e) => update({ hibernateAfterMinutes: Number(e.target.value) })}
        >
          <option value={0}>{t('common.never')}</option>
          <option value={15}>{t('set.hibernate.after', { n: 15 })}</option>
          <option value={30}>{t('set.hibernate.after', { n: 30 })}</option>
          <option value={60}>{t('set.hibernate.1h')}</option>
          <option value={120}>{t('set.hibernate.2h')}</option>
        </select>
      </Row>

      <Row label={t('set.closeToTray')} desc={t('set.closeToTray.desc')}>
        <Switch on={settings.closeToTray} onChange={(v) => update({ closeToTray: v })} />
      </Row>

      <Row label={t('set.onTop')} desc={t('set.onTop.desc')}>
        <Switch on={!!settings.alwaysOnTop} onChange={(v) => update({ alwaysOnTop: v })} />
      </Row>

      <Row label={t('set.spellcheck')} desc={t('set.spellcheck.desc')}>
        <Switch on={settings.spellcheck} onChange={(v) => update({ spellcheck: v })} />
      </Row>

      <Row label={t('set.backup')} desc={t('set.backup.desc')}>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn btn-secondary" onClick={() => window.socialite.exportConfig()}>
            <Upload size={14} /> {t('common.export')}
          </button>
          <button className="btn btn-secondary" onClick={() => window.socialite.importConfig()}>
            <Download size={14} /> {t('common.import')}
          </button>
        </div>
      </Row>

      <Row label={t('set.autoBackup')} desc={t('set.autoBackup.desc')}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <button className="btn btn-secondary" onClick={() => window.socialite.openBackupFolder()}>
            <FolderOpen size={14} /> {t('set.autoBackup.open')}
          </button>
          <Switch on={!!settings.autoBackup} onChange={(v) => update({ autoBackup: v })} />
        </div>
      </Row>

      <ExternalBrowserRow />
    </div>
  )
}

function ExternalBrowserRow(): JSX.Element {
  const t = useT()
  const externalBrowserPath = useStore((s) => s.state.settings.externalBrowserPath)
  const [detected, setDetected] = useState<DetectedBrowser[]>([])

  useEffect(() => {
    window.socialite.detectInstalledBrowsers().then(setDetected)
  }, [])

  const isCustom = externalBrowserPath !== '' && !detected.some((b) => b.path === externalBrowserPath)

  async function onPickCustom(): Promise<void> {
    const picked = await window.socialite.pickCustomBrowser()
    if (picked) await window.socialite.updateSettings({ externalBrowserPath: picked })
  }

  return (
    <Row
      label={t('set.loginBrowser')}
      desc={t('set.loginBrowser.desc')}
    >
      <select
        value={isCustom ? '__custom__' : externalBrowserPath}
        onChange={(e) => {
          if (e.target.value === '__custom__') onPickCustom()
          else window.socialite.updateSettings({ externalBrowserPath: e.target.value })
        }}
      >
        <option value="">{t('set.loginBrowser.auto')}{detected[0] ? ` (${detected[0].name})` : ''}</option>
        {detected.map((b) => (
          <option key={b.path} value={b.path}>
            {b.name}
          </option>
        ))}
        <option value="__custom__">{t('set.loginBrowser.custom')}{isCustom ? ` (${externalBrowserPath})` : ''}</option>
      </select>
    </Row>
  )
}

function ProfilesTab(): JSX.Element {
  const t = useT()
  const profiles = useStore((s) => s.state.profiles)
  const [editing, setEditing] = useState<Profile | 'new' | null>(null)

  return (
    <div>
      <h3>{t('set.profiles.title')}</h3>
      <p className="section-desc">{t('set.profiles.desc')}</p>

      {profiles.map((p) => (
        <div className="ext-row" key={p.id}>
          <div className="ext-icon" style={{ background: `${p.color}22`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <ProfileIcon name={p.icon} size={16} color={p.color} />
          </div>
          <div className="ext-meta">
            <div className="ext-name">{profileLabel(p, t)}</div>
            <div className="ext-sub">{p.services.length === 1 ? t('set.profiles.networks1') : t('set.profiles.networks', { n: p.services.length })}</div>
          </div>
          <button className="btn btn-ghost" onClick={() => setEditing(p)}>
            {t('common.edit')}
          </button>
        </div>
      ))}

      <button className="btn-add-service" style={{ marginTop: 12 }} onClick={() => setEditing('new')}>
        <Plus size={15} /> {t('set.profiles.new')}
      </button>

      {editing && <ProfileModal profile={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </div>
  )
}

function FocusModeRow({ focusUntil }: { focusUntil: number }): JSX.Element {
  const t = useT()
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 15_000)
    return () => clearInterval(t)
  }, [])
  const left = focusUntil - now
  const active = left > 0
  const start = (minutes: number): Promise<unknown> => window.socialite.updateSettings({ focusUntil: Date.now() + minutes * 60_000 })
  return (
    <Row
      label={t('set.notif.focus')}
      desc={active ? t('set.notif.focus.active', { n: Math.ceil(left / 60_000) }) : t('set.notif.focus.idle')}
    >
      <div style={{ display: 'flex', gap: 6 }}>
        {active ? (
          <button className="btn btn-secondary" onClick={() => window.socialite.updateSettings({ focusUntil: 0 })}>
            {t('set.notif.focus.stop')}
          </button>
        ) : (
          [25, 50, 120].map((m) => (
            <button key={m} className="btn btn-secondary" onClick={() => start(m)}>
              {m >= 60 ? t('set.notif.focus.hours', { n: m / 60 }) : t('set.notif.focus.minutes', { n: m })}
            </button>
          ))
        )}
      </div>
    </Row>
  )
}

function NotificationsTab(): JSX.Element {
  const t = useT()
  const lang = useLang()
  const state = useStore((s) => s.state)
  const settings = state.settings

  async function update(patch: Partial<typeof settings>): Promise<void> {
    await window.socialite.updateSettings(patch)
  }

  async function updateDnd(patch: Partial<typeof settings.dnd>): Promise<void> {
    await window.socialite.updateSettings({ dnd: { ...settings.dnd, ...patch } })
  }

  return (
    <div>
      <h3>{t('set.notif.title')}</h3>
      <p className="section-desc">{t('set.notif.desc')}</p>

      <Row label={t('set.notif.master')} desc={t('set.notif.master.desc')}>
        <Switch on={settings.globalNotifications} onChange={(v) => update({ globalNotifications: v })} />
      </Row>

      <Row label={t('set.notif.focusClick')} desc={t('set.notif.focusClick.desc')}>
        <Switch on={settings.focusOnNotificationClick} onChange={(v) => update({ focusOnNotificationClick: v })} />
      </Row>

      <Row label={t('set.notif.dnd')} desc={t('set.notif.dnd.desc')}>
        <Switch on={settings.dnd.enabled} onChange={(v) => updateDnd({ enabled: v })} />
      </Row>

      {settings.dnd.enabled && (
        <Row label={t('set.notif.schedule')} desc={t('set.notif.schedule.desc')}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <input className="text-input" type="time" value={settings.dnd.start} onChange={(e) => updateDnd({ start: e.target.value })} />
            <span style={{ color: 'var(--text-tertiary)' }}>–</span>
            <input className="text-input" type="time" value={settings.dnd.end} onChange={(e) => updateDnd({ end: e.target.value })} />
          </div>
        </Row>
      )}

      {settings.dnd.enabled && (
        <Row label={t('set.notif.days')} desc={t('set.notif.days.desc')}>
          <div style={{ display: 'flex', gap: 4 }} role="group" aria-label={t('set.notif.daysGroup')}>
            {[0, 1, 2, 3, 4, 5, 6].map((i) => {
              // 2023-01-01 fue domingo (= día 0): los nombres salen del idioma activo.
              const day = new Date(2023, 0, 1 + i)
              const initial = day.toLocaleDateString(lang, { weekday: 'narrow' })
              const on = (settings.dnd.days ?? []).includes(i)
              return (
                <button
                  key={i}
                  className={`day-chip${on ? ' on' : ''}`}
                  aria-pressed={on}
                  aria-label={day.toLocaleDateString(lang, { weekday: 'long' })}
                  onClick={() => updateDnd({ days: on ? settings.dnd.days.filter((x) => x !== i) : [...settings.dnd.days, i].sort() })}
                >
                  {initial}
                </button>
              )
            })}
          </div>
        </Row>
      )}

      <FocusModeRow focusUntil={settings.focusUntil} />

      <div className="catalog-category" style={{ marginTop: 20 }}>
        {t('set.notif.perNetwork')}
      </div>
      {state.profiles.map((profile) => (
        <div key={profile.id} style={{ marginBottom: 10 }}>
          <div className="settings-row-desc" style={{ margin: '10px 0 2px', display: 'flex', alignItems: 'center', gap: 6 }}>
            <ProfileIcon name={profile.icon} size={13} color={profile.color} />
            {profileLabel(profile, t)}
          </div>
          {profile.services.length === 0 && <div className="settings-row-desc">{t('set.notif.noNetworks')}</div>}
          {profile.services.map((instance) => {
            const entry = getCatalogEntry(instance.catalogId)
            if (!entry) return null
            return (
              <Row key={instance.instanceId} label={instance.customName || entry.name}>
                <Switch
                  on={instance.notificationsEnabled}
                  onChange={(v) => window.socialite.updateService(profile.id, instance.instanceId, { notificationsEnabled: v })}
                />
              </Row>
            )
          })}
        </div>
      ))}
    </div>
  )
}

function ExtensionsTab(): JSX.Element {
  const t = useT()
  const [extensionsList, setExtensionsList] = useState<InstalledExtension[]>([])
  const [detectOpen, setDetectOpen] = useState(false)
  const [storeInput, setStoreInput] = useState('')
  const [storeBusy, setStoreBusy] = useState(false)
  const [storeError, setStoreError] = useState<string | null>(null)

  async function refresh(): Promise<void> {
    setExtensionsList(await window.socialite.listExtensions())
  }

  useEffect(() => {
    refresh()
  }, [])

  async function addFromStore(): Promise<void> {
    if (!storeInput.trim() || storeBusy) return
    setStoreBusy(true)
    setStoreError(null)
    try {
      const added = await window.socialite.addStoreExtension(storeInput)
      useStore.getState().toast(t('toast.extensionAdded', { name: added.name }), 'success')
      setStoreInput('')
      refresh()
    } catch (err) {
      // Electron antepone "Error invoking remote method '…': Error: " al mensaje real.
      setStoreError((err as Error).message.replace(/^.*?Error: /, ''))
    } finally {
      setStoreBusy(false)
    }
  }

  return (
    <div>
      <h3>{t('set.ext.title')}</h3>
      <p className="section-desc">{t('set.ext.desc')}</p>

      <div className="banner">
        <span>{t('set.ext.banner')}</span>
      </div>

      <div className="ext-store">
        <label className="field-label" htmlFor="ext-store-input">
          {t('set.ext.store')}
        </label>
        <div className="ext-store-row">
          <input
            id="ext-store-input"
            className="text-input"
            value={storeInput}
            placeholder={t('set.ext.storePlaceholder')}
            onChange={(e) => setStoreInput(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && void addFromStore()}
          />
          <button className="btn btn-primary" disabled={storeBusy || !storeInput.trim()} onClick={() => void addFromStore()}>
            <Download size={14} /> {storeBusy ? t('set.ext.storeBusy') : t('set.ext.storeAdd')}
          </button>
          <button className="btn btn-secondary" onClick={() => void window.socialite.openExternal('https://chromewebstore.google.com/category/extensions')}>
            {t('set.ext.storeOpen')}
          </button>
        </div>
        {storeError && (
          <p className="ext-store-error" role="alert">
            {storeError}
          </p>
        )}
      </div>

      <div style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
        <button className="btn btn-secondary" onClick={() => setDetectOpen(true)}>
          <Puzzle size={14} /> {t('set.ext.detect')}
        </button>
        <button
          className="btn btn-secondary"
          onClick={async () => {
            const res = await window.socialite.addUnpackedExtension()
            if (res) refresh()
          }}
        >
          <FolderInput size={14} /> {t('set.ext.loadFolder')}
        </button>
        <button
          className="btn btn-secondary"
          onClick={async () => {
            const res = await window.socialite.addXpiExtension()
            if (res) refresh()
          }}
        >
          <FolderInput size={14} /> {t('set.ext.loadXpi')}
        </button>
      </div>

      {extensionsList.length === 0 && <p className="section-desc">{t('set.ext.none')}</p>}

      {extensionsList.map((ext) => (
        <ExtensionItem
          key={ext.id}
          ext={ext}
          onChanged={refresh}
          onRemove={async () => {
            await window.socialite.removeExtension(ext.id)
            useStore.getState().toast(t('toast.extensionRemoved', { name: ext.name }), 'info')
            refresh()
          }}
        />
      ))}

      {detectOpen && <DetectExtensionsModal onClose={() => setDetectOpen(false)} onImported={refresh} />}
    </div>
  )
}

function BrowserSettingsTab(): JSX.Element {
  const t = useT()
  const settings = useStore((s) => s.state.settings)
  const confirmAction = useStore((s) => s.confirmAction)
  const [customUrl, setCustomUrl] = useState(settings.customSearchUrl)
  const [note, setNote] = useState<string | null>(null)
  const update = (patch: Partial<typeof settings>): Promise<void> => window.socialite.updateSettings(patch)
  const customInvalid = customUrl.trim() !== '' && !isValidSearchTemplate(customUrl.trim())

  function commitCustom(): void {
    const value = customUrl.trim()
    if (value === settings.customSearchUrl) return
    if (value === '' || isValidSearchTemplate(value)) void update({ customSearchUrl: value })
  }

  async function wipe(kind: 'history' | 'cookies'): Promise<void> {
    const ok = await confirmAction({
      title: t(kind === 'history' ? 'set.data.history' : 'set.data.cookies'),
      message: t(kind === 'history' ? 'set.data.history.confirm' : 'set.data.cookies.confirm'),
      confirmLabel: t('common.clear'),
      danger: true
    })
    if (!ok) return
    if (kind === 'history') await window.socialite.clearHistory(null, 0)
    else await window.socialite.clearBrowserSiteData()
    setNote(t('set.data.done'))
    setTimeout(() => setNote(null), 3000)
  }

  return (
    <div>
      <h3>{t('set.browser.title')}</h3>
      <p className="section-desc">{t('set.browser.desc')}</p>

      <Row label={t('set.zoom')} desc={t('set.zoom.desc')}>
        <select aria-label={t('set.zoom')} value={settings.defaultZoom} onChange={(e) => update({ defaultZoom: Number(e.target.value) })}>
          {ZOOM_STEPS.filter((z) => z >= 0.5 && z <= 2).map((z) => (
            <option key={z} value={z}>
              {Math.round(z * 100)}%
            </option>
          ))}
        </select>
      </Row>
      <Row label={t('set.search')}>
        <select aria-label={t('set.search')} value={settings.searchEngine} onChange={(e) => update({ searchEngine: e.target.value as SearchEngineId })}>
          {SEARCH_ENGINES.map((e) => (
            <option key={e.id} value={e.id}>
              {e.name}
            </option>
          ))}
          <option value="custom">{t('set.search.custom')}</option>
        </select>
      </Row>
      {settings.searchEngine === 'custom' && (
        <Row label={t('set.search.customUrl')} desc={customInvalid ? t('set.search.customUrl.bad') : t('set.search.customUrl.desc')}>
          <input
            className="text-input"
            style={{ width: 260 }}
            aria-label={t('set.search.customUrl')}
            aria-invalid={customInvalid}
            placeholder="https://example.com/search?q=%s"
            value={customUrl}
            onChange={(e) => setCustomUrl(e.target.value)}
            onBlur={commitCustom}
            onKeyDown={(e) => e.key === 'Enter' && commitCustom()}
          />
        </Row>
      )}
      <Row label={t('set.search.suggest')} desc={t('set.search.suggest.desc')}>
        <Switch on={settings.searchSuggestions} onChange={(v) => update({ searchSuggestions: v })} />
      </Row>
      <Row label={t('set.bmBar')}>
        <Switch on={settings.showBookmarksBar} onChange={(v) => update({ showBookmarksBar: v })} />
      </Row>
      <Row label={t('set.history.save')}>
        <Switch on={settings.saveHistory} onChange={(v) => update({ saveHistory: v })} />
      </Row>
      <Row label={t('set.startup')}>
        <select aria-label={t('set.startup')} value={settings.startupTabs} onChange={(e) => update({ startupTabs: e.target.value as typeof settings.startupTabs })}>
          <option value="blank">{t('set.startup.blank')}</option>
          <option value="restore">{t('set.startup.restore')}</option>
        </select>
      </Row>
      <Row label={t('set.tabSleep')} desc={t('set.tabSleep.desc')}>
        <select aria-label={t('set.tabSleep')} value={settings.tabSleepMinutes ?? 30} onChange={(e) => update({ tabSleepMinutes: Number(e.target.value) })}>
          <option value={0}>{t('common.never')}</option>
          <option value={15}>{t('set.hibernate.after', { n: 15 })}</option>
          <option value={30}>{t('set.hibernate.after', { n: 30 })}</option>
          <option value={60}>{t('set.hibernate.1h')}</option>
          <option value={120}>{t('set.hibernate.2h')}</option>
        </select>
      </Row>
      <Row label={t('set.browserDark')} desc={t('set.browserDark.desc')}>
        <select className="text-input" aria-label={t('set.browserDark')} value={settings.browserDarkMode ?? 'off'} onChange={(e) => update({ browserDarkMode: e.target.value as DarkMode })}>
          <option value="off">{t('set.dark.off')}</option>
          <option value="auto">{t('set.dark.auto')}</option>
          <option value="force">{t('set.dark.force')}</option>
        </select>
      </Row>

      <h3 style={{ marginTop: 24 }}>{t('set.downloads')}</h3>
      <Row label={t('set.downloads.ask')}>
        <Switch on={settings.askDownloadLocation} onChange={(v) => update({ askDownloadLocation: v })} />
      </Row>
      <Row label={t('set.downloads.folder')} desc={settings.downloadFolder || t('set.downloads.default')}>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn btn-secondary" onClick={() => void window.socialite.pickDownloadFolder()}>
            <FolderInput size={14} /> {t('set.downloads.choose')}
          </button>
          {settings.downloadFolder && (
            <button className="btn btn-secondary" onClick={() => void update({ downloadFolder: '' })}>
              {t('common.reset')}
            </button>
          )}
        </div>
      </Row>

      <h3 style={{ marginTop: 24 }}>{t('set.data')}</h3>
      <Row label={t('set.data.history')}>
        <button className="btn btn-secondary" onClick={() => void wipe('history')}>
          <Trash2 size={14} /> {t('common.clear')}
        </button>
      </Row>
      <Row label={t('set.data.cookies')} desc={t('set.data.cookies.desc')}>
        <button className="btn btn-secondary" onClick={() => void wipe('cookies')}>
          <Trash2 size={14} /> {t('common.clear')}
        </button>
      </Row>
      {note && (
        <p className="section-desc" role="status">
          {note}
        </p>
      )}
    </div>
  )
}

function PrivacyTab(): JSX.Element {
  const t = useT()
  const settings = useStore((s) => s.state.settings)

  return (
    <div>
      <h3>{t('set.privacy.title')}</h3>
      <p className="section-desc">{t('set.privacy.desc')}</p>

      <Row label={t('set.privacy.trackers')} desc={t('set.privacy.trackers.desc')}>
        <Switch on={settings.blockTrackers} onChange={(v) => window.socialite.updateSettings({ blockTrackers: v })} />
      </Row>

      <SitePermissionsSection />
      <SessionsSection />
      <StorageSection />
    </div>
  )
}

function SitePermissionsSection(): JSX.Element {
  const t = useT()
  const [sites, setSites] = useState<Record<string, 'allow' | 'deny'>>({})
  useEffect(() => {
    void window.socialite.listSitePermissions().then(setSites)
  }, [])
  const entries = Object.entries(sites).sort(([a], [b]) => a.localeCompare(b))
  return (
    <section className="settings-section" data-setting="set.perm.title">
      <h3>{t('set.perm.title')}</h3>
      <p className="section-desc">{t('set.perm.desc')}</p>
      {entries.length === 0 && <p className="section-desc">{t('set.perm.empty')}</p>}
      {entries.map(([origin, decision]) => {
        const host = origin.replace(/^https?:\/\//, '')
        return (
          <div className="settings-row" key={origin}>
            <div>
              <div className="settings-row-label">{host}</div>
              <div className="settings-row-desc">{t(decision === 'allow' ? 'set.perm.allowed' : 'set.perm.denied')}</div>
            </div>
            <button className="btn btn-secondary" aria-label={t('set.perm.remove', { site: host })} onClick={() => void window.socialite.removeSitePermission(origin).then(setSites)}>
              <Trash2 size={14} />
            </button>
          </div>
        )
      })}
    </section>
  )
}

function SessionsSection(): JSX.Element {
  const t = useT()
  const profiles = useStore((s) => s.state.profiles)
  const confirmAction = useStore((s) => s.confirmAction)
  const [note, setNote] = useState<string | null>(null)
  const withServices = profiles.filter((p) => p.services.length > 0)

  async function signOut(profile: Profile, instanceId: string, name: string, url: string): Promise<void> {
    const ok = await confirmAction({ title: t('sb.logoutTitle', { name }), message: t('sb.logoutMsg'), confirmLabel: t('sb.logoutConfirm'), danger: true })
    if (!ok) return
    await window.socialite.clearServiceData(profile.id, instanceId, url)
    setNote(t('set.privacy.session.done', { name }))
  }

  return (
    <section className="settings-section" data-setting="set.privacy.session">
      <h3>{t('set.privacy.session')}</h3>
      <p className="section-desc">{withServices.length > 0 ? t('set.privacy.session.desc') : t('set.privacy.session.none')}</p>
      {withServices.map((profile) => (
        <div key={profile.id}>
          {profiles.length > 1 && (
            <div className="settings-group">
              <ProfileIcon name={profile.icon} size={13} color={profile.color} />
              {profileLabel(profile, t)}
            </div>
          )}
          {displayOrder(profile.services)
            .map((instance) => {
              const entry = getCatalogEntry(instance.catalogId)
              if (!entry) return null
              const name = instance.customName || entry.name
              return (
                <div className="session-row" key={instance.instanceId}>
                  <ServiceIcon service={entry} size={22} radius={7} />
                  <span className="settings-row-label">{name}</span>
                  <button className="btn btn-secondary" onClick={() => void signOut(profile, instance.instanceId, name, entry.url)}>
                    <LogOut size={14} /> {t('set.privacy.session.close')}
                  </button>
                </div>
              )
            })}
        </div>
      ))}
      {note && (
        <p className="section-desc" role="status">
          {note}
        </p>
      )}
    </section>
  )
}

const STORAGE_PARTS: { key: keyof Omit<StorageUsage, 'total'>; label: TKey; desc: TKey; color: string }[] = [
  { key: 'cache', label: 'set.storage.cache', desc: 'set.storage.cache.desc', color: 'var(--accent)' },
  { key: 'codeCache', label: 'set.storage.code', desc: 'set.storage.code.desc', color: 'var(--warning)' },
  { key: 'offline', label: 'set.storage.offline', desc: 'set.storage.offline.desc', color: 'var(--success)' },
  { key: 'sessions', label: 'set.storage.sessions', desc: 'set.storage.sessions.desc', color: 'var(--text-tertiary)' }
]

const CACHE_LIMITS = [0, 100, 250, 500, 1024, 2048]

function StorageSection(): JSX.Element {
  const t = useT()
  const lang = useLang()
  const limit = useStore((s) => s.state.settings.cacheLimitMB)
  const confirmAction = useStore((s) => s.confirmAction)
  const [usage, setUsage] = useState<StorageUsage | null>(null)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<string | null>(null)

  const refresh = useCallback(async (): Promise<StorageUsage> => {
    const next = await window.socialite.getStorageUsage()
    setUsage(next)
    return next
  }, [])

  useEffect(() => {
    refresh()
  }, [refresh])

  async function clear(): Promise<void> {
    const ok = await confirmAction({ title: t('set.storage.confirmTitle'), message: t('set.storage.confirmMsg'), confirmLabel: t('set.storage.clear') })
    if (!ok) return
    setBusy(true)
    setNote(null)
    const before = usage?.total ?? 0
    try {
      await window.socialite.clearCache()
      const after = await refresh()
      setNote(t('set.storage.cleared', { size: formatBytes(Math.max(0, before - after.total), lang) }))
    } finally {
      setBusy(false)
    }
  }

  const limitLabel = (mb: number): string => (mb === 0 ? t('set.storage.limit.off') : mb >= 1024 ? t('set.storage.limit.gb', { n: mb / 1024 }) : t('set.storage.limit.mb', { n: mb }))
  const total = usage?.total || 1

  return (
    <section className="settings-section" data-setting="set.storage.title">
      <h3>{t('set.storage.title')}</h3>
      <p className="section-desc">{t('set.storage.desc')}</p>

      {usage ? (
        <>
          <div className="storage-bar" aria-hidden="true">
            {STORAGE_PARTS.map((p) => (
              <span key={p.key} style={{ width: `${(usage[p.key] / total) * 100}%`, background: p.color }} />
            ))}
          </div>
          {STORAGE_PARTS.map((p) => (
            <div className="storage-row" key={p.key}>
              <span className="storage-dot" style={{ background: p.color }} />
              <div className="storage-row-text">
                <div className="settings-row-label">{t(p.label)}</div>
                <div className="settings-row-desc">{t(p.desc)}</div>
              </div>
              <span className="storage-row-size">{formatBytes(usage[p.key], lang)}</span>
            </div>
          ))}
          <div className="storage-row">
            <div className="storage-row-text settings-row-label">{t('set.storage.total')}</div>
            <span className="storage-row-size" style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
              {formatBytes(usage.total, lang)}
            </span>
          </div>
        </>
      ) : (
        <p className="section-desc">{t('set.storage.loading')}</p>
      )}

      <div style={{ display: 'flex', gap: 8, alignItems: 'center', margin: '14px 0 6px', flexWrap: 'wrap' }}>
        <button className="btn btn-primary" disabled={busy} onClick={clear}>
          <Trash2 size={14} /> {busy ? t('set.storage.clearing') : t('set.storage.clear')}
        </button>
        <button className="btn btn-secondary" disabled={busy} onClick={refresh}>
          <RefreshCw size={14} /> {t('set.storage.refresh')}
        </button>
        {note && (
          <span className="settings-row-desc" role="status">
            {note}
          </span>
        )}
      </div>

      <Row label={t('set.storage.limit')} desc={t('set.storage.limit.desc')}>
        <select aria-label={t('set.storage.limit')} value={limit ?? 500} onChange={(e) => window.socialite.updateSettings({ cacheLimitMB: Number(e.target.value) })}>
          {CACHE_LIMITS.map((mb) => (
            <option key={mb} value={mb}>
              {limitLabel(mb)}
            </option>
          ))}
        </select>
      </Row>
    </section>
  )
}

function AboutTab(): JSX.Element {
  const t = useT()
  const [version, setVersion] = useState('')
  const [status, setStatus] = useState<UpdateStatus>({ state: 'idle' })

  useEffect(() => {
    window.socialite.getAppVersion().then(setVersion)
    window.socialite.getUpdateStatus().then(setStatus)
    return window.socialite.onUpdateStatus(setStatus)
  }, [])

  return (
    <div>
      <h3>{t('set.about.title')}</h3>
      <p className="section-desc">{t('set.about.version', { version: version || '…' })}</p>

      <div className="update-card">
        <div className="update-card-text">
          <UpdateMessage status={status} />
        </div>
        <UpdateAction status={status} />
      </div>
      {window.socialite.platform === 'linux' && <p className="update-hint selectable">{t('update.cliHint', { command: 'socialite --update' })}</p>}

      <p style={{ fontSize: 13, lineHeight: 1.6, color: 'var(--text-secondary)' }}>
        {t('set.about.text')}
      </p>
      <p style={{ fontSize: 12, color: 'var(--text-tertiary)', marginTop: 16 }}>
        {t('set.about.license')}
      </p>
    </div>
  )
}

function UpdateMessage({ status }: { status: UpdateStatus }): JSX.Element {
  const t = useT()
  switch (status.state) {
    case 'checking':
      return <span>{t('update.checking')}</span>
    case 'none':
      return <span>{t('update.none')}</span>
    case 'available':
      return <span>{t('update.available', { version: status.version })}</span>
    case 'downloading':
      return <span>{t('update.downloading', { version: status.version, percent: status.percent })}</span>
    case 'downloaded':
      return <span>{status.problem ?? t('update.downloaded', { version: status.version })}</span>
    case 'installing':
      return <span>{t('update.installing', { version: status.version })}</span>
    case 'unsupported':
      return <span>{status.reason}</span>
    case 'error':
      return <span style={{ color: 'var(--danger-text)' }}>{t('update.error', { message: status.message })}</span>
    default:
      return <span>{t('update.idle')}</span>
  }
}

function UpdateAction({ status }: { status: UpdateStatus }): JSX.Element | null {
  const t = useT()
  if (status.state === 'available') {
    return (
      <button className="btn btn-primary" onClick={() => window.socialite.downloadUpdate()}>
        <Download size={14} /> {t('update.download')}
      </button>
    )
  }
  if (status.state === 'downloaded') {
    return (
      <button className="btn btn-primary" onClick={() => window.socialite.installUpdate()}>
        <RefreshCw size={14} /> {t('update.install')}
      </button>
    )
  }
  if (status.state === 'checking' || status.state === 'downloading' || status.state === 'installing' || status.state === 'unsupported') return null
  return (
    <button className="btn btn-secondary" onClick={() => window.socialite.checkForUpdates()}>
      <RefreshCw size={14} /> {t('update.check')}
    </button>
  )
}
