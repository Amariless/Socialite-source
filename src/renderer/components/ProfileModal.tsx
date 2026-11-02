import { useState } from 'react'
import type { Profile } from '../../shared/types'
import { useStore } from '../state/store'
import { PROFILE_ICON_KEYS, COLOR_ICON_KEYS, DEFAULT_PROFILE_ICON, ProfileIcon, colorIconKey } from '../profileIcons'
import { useEscapeClose } from '../hooks/useEscapeClose'
import { useT, profileLabel } from '../lib/i18n'

const COLOR_PRESETS = ['#6C5CE7', '#0094FF', '#22C55E', '#F5A524', '#FF4D4F', '#EC4899', '#14B8A6', '#8B5CF6']

export default function ProfileModal({
  profile,
  onClose
}: {
  profile: Profile | null
  onClose: () => void
}): JSX.Element {
  useEscapeClose(onClose)
  const t = useT()
  const shownName = profile ? profileLabel(profile, t) : ''
  const [name, setName] = useState(shownName)
  const [icon, setIcon] = useState(profile?.icon ?? DEFAULT_PROFILE_ICON)
  const [color, setColor] = useState(profile?.color ?? COLOR_PRESETS[0])
  const [saving, setSaving] = useState(false)
  const state = useStore((s) => s.state)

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
    await window.socialite.deleteProfile(profile.id)
    onClose()
  }

  return (
    <div className="modal-overlay" onMouseDown={onClose}>
      <div className="modal-card" style={{ width: 460 }} role="dialog" aria-modal="true" aria-labelledby="profile-modal-title" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2 id="profile-modal-title">{profile ? t('pm.edit') : t('pm.new')}</h2>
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

          <label className="settings-row-label" style={{ display: 'block', marginBottom: 8 }}>
            {t('pm.icon')}
          </label>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(8, 1fr)', gap: 6, marginBottom: 16 }}>
            {PROFILE_ICON_KEYS.map((key) => (
              <button
                key={key}
                onClick={() => setIcon(key)}
                className="btn-secondary"
                title={key}
                aria-label={t('pm.iconAria', { key })}
                aria-pressed={icon === key}
                style={{
                  aspectRatio: '1',
                  borderRadius: 10,
                  padding: 0,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderColor: icon === key ? color : undefined,
                  borderWidth: icon === key ? 2 : 1,
                  background: icon === key ? `${color}18` : undefined
                }}
              >
                <ProfileIcon name={key} size={17} color={icon === key ? color : undefined} />
              </button>
            ))}
          </div>

          <label className="settings-row-label" style={{ display: 'block', marginBottom: 8 }}>
            {t('pm.colorIcons')}
          </label>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(8, 1fr)', gap: 6, marginBottom: 20 }}>
            {COLOR_ICON_KEYS.map((key) => {
              const value = colorIconKey(key)
              const selected = icon === value
              return (
                <button
                  key={key}
                  onClick={() => setIcon(value)}
                  className="btn-secondary"
                  title={key}
                  aria-label={t('pm.colorIconAria', { key })}
                  aria-pressed={selected}
                  style={{
                    aspectRatio: '1',
                    borderRadius: 10,
                    padding: 4,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderColor: selected ? color : undefined,
                    borderWidth: selected ? 2 : 1,
                    background: selected ? `${color}18` : undefined
                  }}
                >
                  <ProfileIcon name={value} size={20} />
                </button>
              )
            })}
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
