import { useEffect, useMemo, useState } from 'react'
import { Plus, Settings, Pencil, Trash2 } from 'lucide-react'
import { useStore } from '../state/store'
import type { Profile } from '../../shared/types'
import ProfileModal from './ProfileModal'
import ContextMenu, { type ContextMenuItem } from './ContextMenu'
import { ProfileIcon } from '../profileIcons'
import { useT, profileLabel } from '../lib/i18n'
import { isDarkColor } from '../../shared/browser'

export default function ProfileRail(): JSX.Element {
  const t = useT()
  const profiles = useStore((s) => s.state.profiles)
  const activeProfileId = useStore((s) => s.state.settings.activeProfileId)
  const unread = useStore((s) => s.unread)
  const setActiveInstance = useStore((s) => s.setActiveInstance)
  const openSettings = useStore((s) => s.openSettings)
  const settingsOpen = useStore((s) => s.settingsOpen)
  const setContextMenuOpen = useStore((s) => s.setContextMenuOpen)
  const confirmAction = useStore((s) => s.confirmAction)
  const [editing, setEditing] = useState<Profile | 'new' | null>(null)
  const [menu, setMenu] = useState<{ x: number; y: number; profile: Profile } | null>(null)

  useEffect(() => {
    setContextMenuOpen(menu !== null)
  }, [menu, setContextMenuOpen])

  const unreadByProfile = useMemo(() => {
    const map = new Map<string, number>()
    for (const p of profiles) {
      const total = p.services.reduce((sum, s) => sum + (unread[s.instanceId] ?? 0), 0)
      map.set(p.id, total)
    }
    return map
  }, [profiles, unread])

  async function selectProfile(p: Profile): Promise<void> {
    const { state } = useStore.getState()
    // Pulsar el perfil en el que ya estás lleva a su inicio.
    if (p.id === state.settings.activeProfileId) return setActiveInstance(null)
    await window.socialite.setActiveProfile(p.id)
    // Al volver a un perfil se recupera la red en la que estabas, solo si sigue cargada:
    // cambiar de perfil no pone a cargar nada por su cuenta.
    const { recentInstances, everOpened } = useStore.getState()
    const mine = new Set(p.services.map((x) => x.instanceId))
    setActiveInstance(recentInstances.find((id) => mine.has(id) && everOpened.has(id)) ?? null)
  }

  function menuItems(p: Profile): ContextMenuItem[] {
    return [
      { label: t('rail.edit'), icon: Pencil, onClick: () => setEditing(p) },
      {
        label: t('rail.delete'),
        icon: Trash2,
        separatorBefore: true,
        danger: true,
        disabled: profiles.length <= 1,
        onClick: async () => {
          const ok = await confirmAction({
            title: t('rail.deleteTitle', { name: profileLabel(p, t) }),
            message: t('rail.deleteMsg'),
            confirmLabel: t('rail.delete'),
            danger: true
          })
          if (ok) window.socialite.deleteProfile(p.id)
        }
      }
    ]
  }

  return (
    <div className="profile-rail">
      {profiles.map((p) => {
        const count = unreadByProfile.get(p.id) ?? 0
        const active = p.id === activeProfileId
        return (
          <button
            key={p.id}
            className={`profile-avatar${active ? ' active' : ''}`}
            // El color es el del perfil: relleno en el activo, tenue en los demás.
            style={{ '--avatar': p.color } as React.CSSProperties}
            title={profileLabel(p, t)}
            aria-label={count > 0 ? t('rail.profileUnreadAria', { name: profileLabel(p, t), count }) : t('rail.profileAria', { name: profileLabel(p, t) })}
            aria-pressed={active}
            onClick={() => selectProfile(p)}
            onDoubleClick={() => setEditing(p)}
            onContextMenu={(e) => {
              e.preventDefault()
              setMenu({ x: e.clientX, y: e.clientY, profile: p })
            }}
          >
            <ProfileIcon name={p.icon} size={19} color={active ? (isDarkColor(p.color) ? '#fff' : '#16171a') : p.color} />
            {count > 0 && <span className="unread-dot">{count > 99 ? '99+' : count}</span>}
          </button>
        )
      })}

      <button className="rail-btn" title={t('rail.newProfile')} aria-label={t('rail.newProfile')} onClick={() => setEditing('new')}>
        <Plus size={18} />
      </button>

      <div className="rail-spacer" />

      <button className={`rail-btn${settingsOpen ? ' active' : ''}`} title={t('rail.settings')} aria-label={t('rail.settings')} aria-pressed={settingsOpen} onClick={() => openSettings(!settingsOpen)}>
        <Settings size={18} />
      </button>

      {editing && <ProfileModal profile={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      {menu && <ContextMenu x={menu.x} y={menu.y} items={menuItems(menu.profile)} onClose={() => setMenu(null)} />}
    </div>
  )
}
