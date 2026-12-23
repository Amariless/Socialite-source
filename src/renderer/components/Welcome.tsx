import { useMemo, useRef, useState } from 'react'
import { Check, Ellipsis, ChevronUp } from 'lucide-react'
import type { AppSettings, CatalogService } from '../../shared/types'
import { CATEGORIES } from '../../shared/catalog'
import { categoryKey, LANGUAGES, type Lang } from '../../shared/i18n'
import { useStore, useActiveProfile } from '../state/store'
import { PROFILE_ICON_KEYS, COLOR_ICON_KEYS, DEFAULT_PROFILE_ICON, ProfileIcon, colorIconKey } from '../profileIcons'
import { useFocusTrap } from '../hooks/useFocusTrap'
import { useLang, useT, profileLabel } from '../lib/i18n'
import ServiceIcon from './ServiceIcon'
import Switch, { SwitchLabelContext } from './Switch'

const COLORS = ['#6C5CE7', '#0094FF', '#22C55E', '#F5A524', '#FF4D4F', '#EC4899', '#14B8A6', '#8B5CF6']
const COMMON_ICONS = 15
const STEPS = 4
const THEMES = ['system', 'light', 'dark'] as const

// Bienvenida del primer arranque: idioma y aspecto, primer perfil, redes y unos pocos
// ajustes, con una vista previa de la barra lateral que se va armando. Todo es opcional:
// "Omitir" la cierra y deja lo que ya hubiera. El idioma y el aspecto se ven al momento
// (son de la propia app); lo demás se aplica al terminar, y solo lo que se elige.
export default function Welcome(): JSX.Element {
  const t = useT()
  const lang = useLang()
  const trapRef = useFocusTrap<HTMLDivElement>()
  const profile = useActiveProfile()
  const catalog = useStore((s) => s.catalog)
  const theme = useStore((s) => s.state.settings.theme)
  const settings = useStore((s) => s.state.settings)
  const langSetting = settings.language

  const shownName = profile ? profileLabel(profile, t) : ''
  const [step, setStep] = useState(0)
  const [name, setName] = useState(shownName)
  const [nameTouched, setNameTouched] = useState(false)
  const [icon, setIcon] = useState(profile?.icon ?? DEFAULT_PROFILE_ICON)
  const [color, setColor] = useState(profile?.color ?? COLORS[0])
  const [iconSet, setIconSet] = useState<'line' | 'color'>('line')
  const [allIcons, setAllIcons] = useState(false)
  const [picked, setPicked] = useState<string[]>([])
  const [startAtLogin, setStartAtLogin] = useState(false)
  const [tray, setTray] = useState(settings.closeToTray && settings.minimizeToTray)
  const [memory, setMemory] = useState(true)
  const [busy, setBusy] = useState(false)
  const nameRef = useRef<HTMLInputElement>(null)

  // Mientras no se toque el nombre sigue al idioma ("Personal", "Personnel"…).
  const shownNameNow = nameTouched ? name : shownName

  const apps = useMemo(() => catalog.filter((c) => c.category !== 'Personalizado'), [catalog])
  const chosen = useMemo(() => picked.map((id) => apps.find((a) => a.id === id)).filter((a): a is CatalogService => !!a), [picked, apps])

  const lineValues: string[] = [...PROFILE_ICON_KEYS]
  const colorValues: string[] = COLOR_ICON_KEYS.map(colorIconKey)
  const iconValues = iconSet === 'line' ? lineValues : colorValues
  const common = iconValues.slice(0, COMMON_ICONS)
  const shownIcons = allIcons ? iconValues : iconValues.includes(icon) && !common.includes(icon) ? [...common.slice(0, -1), icon] : common

  function setLanguage(code: Lang | 'auto'): void {
    void window.socialite.updateSettings({ language: code })
  }
  function setTheme(value: (typeof THEMES)[number]): void {
    void window.socialite.updateSettings({ theme: value })
  }
  function togglePick(id: string): void {
    setPicked((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]))
  }

  async function finish(applyChoices: boolean): Promise<void> {
    if (busy) return
    setBusy(true)
    try {
      if (applyChoices && profile) {
        const finalName = (nameTouched ? name : shownName).trim() || shownName
        const keepDefault = profile.defaultName === true && finalName === shownName
        await window.socialite.updateProfile(profile.id, { name: keepDefault ? profile.name : finalName, icon, color, defaultName: keepDefault })
        for (const id of picked) await window.socialite.addService(profile.id, id)
      }
      const patch: Partial<AppSettings> = { welcomeDone: true }
      if (applyChoices) {
        patch.startAtLogin = startAtLogin
        patch.closeToTray = tray
        patch.minimizeToTray = tray
        patch.hibernateAfterMinutes = memory ? 30 : 0
        patch.tabSleepMinutes = memory ? 30 : 0
      }
      await window.socialite.updateSettings(patch)
    } finally {
      setBusy(false)
    }
  }

  const last = step === STEPS - 1
  function next(): void {
    if (last) void finish(true)
    else setStep((n) => n + 1)
  }

  return (
    <div className="welcome" role="dialog" aria-modal="true" aria-labelledby="welcome-title" ref={trapRef}>
      <aside className="welcome-preview" aria-label={t('welcome.preview')}>
        <div className="welcome-mock" aria-hidden="true">
          <div className="welcome-mock-rail">
            <span className="welcome-mock-avatar" style={{ background: `${color}2b` }}>
              <ProfileIcon name={icon} size={18} color={color} />
            </span>
            <span className="welcome-mock-plus" />
          </div>
          <div className="welcome-mock-side">
            <div className="welcome-mock-name" style={{ '--mock-accent': color } as React.CSSProperties}>
              {shownNameNow || '\u00a0'}
            </div>
            <div className="welcome-mock-search" />
            {chosen.length === 0 && <div className="welcome-mock-empty">{t('welcome.noApps')}</div>}
            <ul className="welcome-mock-list">
              {chosen.slice(0, 9).map((a, i) => (
                <li key={a.id} className={i === 0 ? 'active' : undefined} style={i === 0 ? ({ '--mock-accent': color } as React.CSSProperties) : undefined}>
                  <ServiceIcon service={a} size={20} radius={6} />
                  <span>{a.name}</span>
                </li>
              ))}
              {chosen.length > 9 && <li className="more">+{chosen.length - 9}</li>}
            </ul>
          </div>
          <div className="welcome-mock-main" />
        </div>
      </aside>

      <section className="welcome-panel">
        <header className="welcome-head">
          <ol className="welcome-dots" aria-label={t('welcome.stepOf', { n: step + 1, total: STEPS })}>
            {Array.from({ length: STEPS }, (_, i) => (
              <li key={i} className={i === step ? 'on' : i < step ? 'done' : undefined} />
            ))}
          </ol>
          <button className="btn btn-ghost" onClick={() => void finish(false)} disabled={busy}>
            {t('welcome.skip')}
          </button>
        </header>

        <div className="welcome-body" key={step}>
          {step === 0 && (
            <>
              <h1 id="welcome-title">{t('welcome.hello')}</h1>
              <div className="welcome-label">{t('welcome.language')}</div>
              <div className="welcome-langs" role="group" aria-label={t('welcome.language')}>
                <button className="welcome-card welcome-card-auto" aria-pressed={langSetting === 'auto'} onClick={() => setLanguage('auto')}>
                  {t('welcome.auto', { lang: LANGUAGES.find((l) => l.code === lang)?.label ?? lang })}
                  {langSetting === 'auto' && <Check size={15} />}
                </button>
                {LANGUAGES.map((l) => (
                  <button key={l.code} className="welcome-card" aria-pressed={langSetting === l.code} onClick={() => setLanguage(l.code)} lang={l.code}>
                    {l.label}
                    {langSetting === l.code && <Check size={15} />}
                  </button>
                ))}
              </div>
              <div className="welcome-label">{t('welcome.look')}</div>
              <div className="welcome-themes" role="group" aria-label={t('welcome.look')}>
                {THEMES.map((v) => (
                  <button key={v} className="welcome-theme" aria-pressed={theme === v} onClick={() => setTheme(v)}>
                    <span className={`welcome-swatch ${v}`} aria-hidden="true">
                      <i />
                      <i />
                    </span>
                    {t(`set.theme.${v}` as const)}
                  </button>
                ))}
              </div>
            </>
          )}

          {step === 1 && (
            <>
              <h1 id="welcome-title">{t('welcome.profileTitle')}</h1>
              <input
                ref={nameRef}
                className="text-input welcome-name"
                value={shownNameNow}
                autoFocus
                onFocus={(e) => e.currentTarget.select()}
                maxLength={40}
                placeholder={t('pm.placeholder')}
                aria-label={t('pm.placeholder')}
                onChange={(e) => {
                  setNameTouched(true)
                  setName(e.target.value)
                }}
                onKeyDown={(e) => e.key === 'Enter' && next()}
              />
              <div className="welcome-label welcome-label-row">
                {t('pm.icon')}
                <div className="segmented" role="group" aria-label={t('pm.icon')}>
                  {(['line', 'color'] as const).map((kind) => (
                    <button key={kind} aria-pressed={iconSet === kind} onClick={() => setIconSet(kind)}>
                      {t(kind === 'line' ? 'pm.iconsLine' : 'pm.iconsColor')}
                    </button>
                  ))}
                </div>
              </div>
              <div className="pm-icons" style={{ '--pick': color } as React.CSSProperties}>
                {shownIcons.map((value) => {
                  const key = value.replace(/^.*:/, '')
                  return (
                    <button key={value} className="pm-icon" onClick={() => setIcon(value)} title={key} aria-label={t(iconSet === 'line' ? 'pm.iconAria' : 'pm.colorIconAria', { key })} aria-pressed={icon === value}>
                      <ProfileIcon name={value} size={iconSet === 'line' ? 17 : 20} color={iconSet === 'line' && icon === value ? color : undefined} />
                    </button>
                  )
                })}
                {iconValues.length > COMMON_ICONS && (
                  <button className="pm-icon pm-icon-more" onClick={() => setAllIcons((v) => !v)} title={t(allIcons ? 'pm.less' : 'pm.more')} aria-label={t(allIcons ? 'pm.less' : 'pm.more')} aria-expanded={allIcons}>
                    {allIcons ? <ChevronUp size={17} /> : <Ellipsis size={17} />}
                  </button>
                )}
              </div>
              <div className="welcome-label">{t('pm.color')}</div>
              <div className="welcome-colors">
                {COLORS.map((c) => (
                  <button key={c} onClick={() => setColor(c)} aria-label={t('pm.colorAria', { color: c })} aria-pressed={color === c} style={{ background: c }} />
                ))}
              </div>
            </>
          )}

          {step === 2 && (
            <>
              <h1 id="welcome-title">{t('welcome.appsTitle')}</h1>
              <p className="welcome-hint">
                {t('welcome.appsHint')}
                {picked.length > 0 && <strong> {t('welcome.appsCount', { n: picked.length })}</strong>}
              </p>
              <div className="welcome-apps">
                {CATEGORIES.map((category) => {
                  const items = apps.filter((a) => a.category === category)
                  if (items.length === 0) return null
                  const key = categoryKey(category)
                  return (
                    <div key={category}>
                      <div className="welcome-label">{key ? t(key) : category}</div>
                      <div className="welcome-app-grid">
                        {items.map((a) => {
                          const on = picked.includes(a.id)
                          return (
                            <button key={a.id} className="welcome-app" aria-pressed={on} onClick={() => togglePick(a.id)} title={a.name}>
                              <ServiceIcon service={a} size={34} radius={10} />
                              <span>{a.name}</span>
                              {on && (
                                <b aria-hidden="true">
                                  <Check size={12} strokeWidth={3} />
                                </b>
                              )}
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  )
                })}
              </div>
            </>
          )}

          {step === 3 && (
            <>
              <h1 id="welcome-title">{t('welcome.optionsTitle')}</h1>
              <div className="welcome-options">
                <Option label={t('set.startAtLogin')} desc={t('set.startAtLogin.desc')} on={startAtLogin} onChange={setStartAtLogin} />
                <Option label={t('set.closeToTray')} desc={t('set.closeToTray.desc')} on={tray} onChange={setTray} />
                <Option label={t('welcome.memory')} desc={t('welcome.memory.desc')} on={memory} onChange={setMemory} />
              </div>
              <p className="welcome-hint">{t('welcome.later')}</p>
            </>
          )}
        </div>

        <footer className="welcome-foot">
          <button className="btn btn-ghost" onClick={() => setStep((n) => n - 1)} style={{ visibility: step === 0 ? 'hidden' : 'visible' }} disabled={busy}>
            {t('welcome.back')}
          </button>
          <button className="btn btn-primary" onClick={next} disabled={busy || (step === 1 && !shownNameNow.trim())}>
            {busy ? t('welcome.setting') : last ? t('welcome.start') : t('welcome.next')}
          </button>
        </footer>
      </section>
    </div>
  )
}

function Option({ label, desc, on, onChange }: { label: string; desc: string; on: boolean; onChange: (v: boolean) => void }): JSX.Element {
  return (
    <SwitchLabelContext.Provider value={label}>
      <div className="welcome-option">
        <div>
          <div className="welcome-option-label">{label}</div>
          <div className="welcome-option-desc">{desc}</div>
        </div>
        <Switch on={on} onChange={onChange} />
      </div>
    </SwitchLabelContext.Provider>
  )
}
