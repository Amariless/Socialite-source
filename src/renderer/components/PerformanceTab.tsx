import { useEffect, useState } from 'react'
import { useStore, activeProfile } from '../state/store'
import { useT, profileLabel } from '../lib/i18n'
import { getCatalogEntry } from '../../shared/catalog'
import { tabNav } from '../lib/browser'
import type { ResourceItem, ResourceReport } from '../../shared/types'
import ServiceIcon from './ServiceIcon'

const EVERY_MS = 3000

export default function PerformanceTab(): JSX.Element {
  const t = useT()
  const profiles = useStore((s) => s.state.profiles)
  const tabs = useStore((s) => s.browserTabs)
  const [report, setReport] = useState<ResourceReport | null>(null)

  // Solo se mide mientras esta pestaña está a la vista.
  useEffect(() => {
    let alive = true
    const load = (): void => void window.socialite.getMetrics().then((r) => alive && setReport(r))
    load()
    const timer = setInterval(load, EVERY_MS)
    return () => {
      alive = false
      clearInterval(timer)
    }
  }, [])

  function describe(item: ResourceItem) {
    const profile = profiles.find((p) => p.id === item.profileId)
    const where = profile ? profileLabel(profile, t) : ''
    if (item.kind === 'tab') {
      const tab = tabs.find((x) => x.wcId === item.wcId)
      if (!tab) return null
      const s = useStore.getState()
      // La que está delante (aunque la tapen los ajustes) no se puede dormir.
      const current = s.mainView === 'browser' && s.activeBrowserTabId === tab.id && activeProfile(s.state)?.id === tab.profileId
      return { key: tab.id, name: !tab.url || tab.url === 'about:blank' ? t('sc.newTab') : tab.title || tab.url, sub: `${t('set.perf.tab')} · ${where}`, entry: null, sleep: current ? null : () => tabNav.get(tab.id)?.sleep() }
    }
    const instance = profile?.services.find((x) => x.instanceId === item.instanceId)
    const entry = instance ? getCatalogEntry(instance.catalogId) : undefined
    if (!instance || !entry) return null
    return { key: instance.instanceId, name: instance.customName || entry.name, sub: where, entry, sleep: () => useStore.getState().closeService(instance.instanceId) }
  }

  const rows = [...(report?.items ?? [])]
    .sort((a, b) => b.memoryMB - a.memoryMB)
    .flatMap((item) => {
      const info = describe(item)
      return info ? [{ item, ...info }] : []
    })

  return (
    <div data-setting="set.perf.title">
      <h3>{t('set.perf.title')}</h3>
      <p className="section-desc">{t('set.perf.desc')}</p>
      {report && (
        <div className="perf-summary">
          <strong>{t('set.perf.total', { mb: report.totalMB })}</strong>
          <span>{t('set.perf.app', { mb: report.otherMB })}</span>
        </div>
      )}
      {report && rows.length === 0 && <p className="settings-row-desc">{t('set.perf.empty')}</p>}
      {rows.map((row) => (
        <div className="session-row perf-row" key={row.key}>
          {row.entry ? <ServiceIcon service={row.entry} size={22} radius={7} /> : <span className="perf-tab-dot" aria-hidden="true" />}
          <div className="perf-name">
            <div className="settings-row-label">{row.name}</div>
            <div className="settings-row-desc">{row.sub}</div>
          </div>
          <span className="perf-num">{t('set.perf.cpu', { n: row.item.cpu })}</span>
          <span className="perf-num perf-mem">{row.item.memoryMB} MB</span>
          <button className="btn btn-ghost" disabled={!row.sleep} onClick={() => row.sleep?.()}>
            {t('set.perf.sleep')}
          </button>
        </div>
      ))}
    </div>
  )
}
