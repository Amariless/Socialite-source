import { useState } from 'react'
import { X, Ellipsis, ChevronUp } from 'lucide-react'
import type { Profile } from '../../shared/types'
import { useStore } from '../state/store'
import { PROFILE_ICON_KEYS, COLOR_ICON_KEYS, DEFAULT_PROFILE_ICON, ProfileIcon, colorIconKey } from '../profileIcons'
import { useEscapeClose } from '../hooks/useEscapeClose'
import { useFocusTrap } from '../hooks/useFocusTrap'
import { useT, profileLabel } from '../lib/i18n'

const COLOR_PRESETS = ['#6C5CE7', '#0094FF', '#22C55E', '#F5A524', '#FF4D4F', '#EC4899', '#14B8A6', '#8B5CF6']
// Iconos que se ven sin desplegar: dos filas contando el botón "Más".
const COMMON_ICONS = 15

type IconSet = 'line' | 'color'

export default function ProfileModal({
  profile,
  onClose
}: {
  profile: Profile | null
  onClose: () => void
}): JSX.Element {
  useEscapeClose(onClose)
  const trapRef = useFocusTrap<HTMLDivElement>()
  const confirmAction = useStore((s) => s.confirmAction)
  const t = useT()
  const shownName = profile ? profileLabel(profile, t) : ''
  const [name, setName] = useState(shownName)
  const [icon, setIcon] = useState(profile?.icon ?? DEFAULT_PROFILE_ICON)
  const [color, setColor] = useState(profile?.color ?? COLOR_PRESETS[0])
  const [saving, setSaving] = useState(false)
  const state = useStore((s) => s.state)
  const lineValues: string[] = [...PROFILE_ICON_KEYS]
  const colorValues: string[] = COLOR_ICON_KEYS.map(colorIconKey)
  const [iconSet, setIconSet] = useState<IconSet>(() => (colorValues.includes(icon) ? 'color' : 'line'))
  const [allIcons, setAllIcons] = useState(false)
  const set = iconSet === 'line' ? lineValues : colorValues
  const common = set.slice(0, COMMON_ICONS)
  // El elegido siempre está a la vista, aunque no sea de los comunes.
  const shownIcons = allIcons ? set : set.includes(icon) && !common.includes(icon) ? [...common.slice(0, -1), icon] : common

  async function save(): Promise<void> {
    if (!name.trim()) return
    setSaving(true)
    if (profile) {
      // Si el nombre sigue siendo el de por defecto (tal como se ve), no se considera renombrado.
      const keepDefault = profile.defaultName === true && name.trim() === shownName
      await window.socialite.updateProfile(profile.id, { name: keepDefault ? profile.name : name.trim(), icon, color, defaultName: keepDefault })
    } else {
      const created = await window.socialite.addProfile({ name: name.trim(), icon, color })
      await window.socialite.setActiveProfile(created.id)
    }
    setSaving(false)
    onClose()
  }

  async function remove(): Promise<void> {
    if (!profile) return
    if (state.profiles.length <= 1) return
    const ok = await confirmAction({ title: t('rail.deleteTitle', { name: shownName }), message: t('rail.deleteMsg'), confirmLabel: t('rail.delete'), danger: true })
    if (!ok) return
    await window.socialite.deleteProfile(profile.id)
    onClose()
  }

  return (
    <div className="modal-overlay" onMouseDown={onClose}>
      <div ref={trapRef} className="modal-card" style={{ width: 460 }} role="dialog" aria-modal="true" aria-labelledby="profile-modal-title" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2 id="profile-modal-title">{profile ? t('pm.edit') : t('pm.new')}</h2>
          <button className="toolbar-icon-btn" style={{ marginLeft: 'auto' }} onClick={onClose} aria-label={t('common.close')}>
            <X size={16} />
          </button>
        </div>
        <div className="modal-body">
          <div style={{ display: 'flex', gap: 14, alignItems: 'center', marginBottom: 20 }}>
            <div
              style={{
                width: 52,
                height: 52,
                borderRadius: 16,
                background: `${color}22`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0
              }}
            >
              <ProfileIcon name={icon} size={26} color={color} />
            </div>
            <input
              className="text-input"
              style={{ flex: 1 }}
              value={name}
              autoFocus
              placeholder={t('pm.placeholder')}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && save()}
            />
          </div>

          <div className="pm-icons-head">
            <span className="settings-row-label">{t('pm.icon')}</span>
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
                <button
                  key={value}
                  className="pm-icon"
                  onClick={() => setIcon(value)}
                  title={key}
                  aria-label={t(iconSet === 'line' ? 'pm.iconAria' : 'pm.colorIconAria', { key })}
                  aria-pressed={icon === value}
                >
                  <ProfileIcon name={value} size={iconSet === 'line' ? 17 : 20} color={iconSet === 'line' && icon === value ? color : undefined} />
                </button>
              )
            })}
            {set.length > COMMON_ICONS && (
              <button className="pm-icon pm-icon-more" onClick={() => setAllIcons((v) => !v)} title={t(allIcons ? 'pm.less' : 'pm.more')} aria-label={t(allIcons ? 'pm.less' : 'pm.more')} aria-expanded={allIcons}>
                {allIcons ? <ChevronUp size={17} /> : <Ellipsis size={17} />}
              </button>
            )}
          </div>

          <label className="settings-row-label" style={{ display: 'block', marginBottom: 8 }}>
            {t('pm.color')}
          </label>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {COLOR_PRESETS.map((c) => (
              <button
                key={c}
                onClick={() => setColor(c)}
                aria-label={t('pm.colorAria', { color: c })}
                aria-pressed={color === c}
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: '50%',
                  background: c,
                  border: color === c ? '3px solid var(--text-primary)' : '2px solid transparent'
                }}
              />
            ))}
          </div>
        </div>
        <div className="modal-footer">
          {profile && state.profiles.length > 1 && (
            <button className="btn btn-danger" style={{ marginRight: 'auto' }} onClick={remove}>
              {t('rail.delete')}
            </button>
          )}
          <button className="btn btn-ghost" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button className="btn btn-primary" disabled={!name.trim() || saving} onClick={save}>
            {t('common.save')}
          </button>
        </div>
      </div>
    </div>
  )
}
