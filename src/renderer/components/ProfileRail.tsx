import { useEffect, useMemo, useState } from 'react'
import { Plus, Settings, Pencil, Trash2 } from 'lucide-react'
import { useStore } from '../state/store'
import type { Profile } from '../../shared/types'
import ProfileModal from './ProfileModal'
import ContextMenu, { type ContextMenuItem } from './ContextMenu'
import { ProfileIcon } from '../profileIcons'

export default function ProfileRail(): JSX.Element {
  const profiles = useStore((s) => s.state.profiles)
  const activeProfileId = useStore((s) => s.state.settings.activeProfileId)
  const unread = useStore((s) => s.unread)
  const setActiveInstance = useStore((s) => s.setActiveInstance)
  const openSettings = useStore((s) => s.openSettings)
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
    await window.socialite.setActiveProfile(p.id)
    // Al entrar a un perfil no se abre ninguna red sola: se queda la pantalla de "elige
    // una red", igual que al arrancar la app.
    setActiveInstance(null)
  }

  function menuItems(p: Profile): ContextMenuItem[] {
    return [
      { label: 'Cambiar nombre / icono…', icon: Pencil, onClick: () => setEditing(p) },
      {
        label: 'Eliminar perfil',
        icon: Trash2,
        separatorBefore: true,
        danger: true,
        disabled: profiles.length <= 1,
        onClick: async () => {
          const ok = await confirmAction({
            title: `¿Eliminar el perfil "${p.name}"?`,
            message: 'Se borrarán el perfil y todas sus redes conectadas, con sus sesiones iniciadas. Esta acción no se puede deshacer.',
            confirmLabel: 'Eliminar perfil',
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
            style={{
              background: active ? `${p.color}2e` : `${p.color}1a`,
              borderColor: active ? p.color : 'transparent'
            }}
            title={p.name}
            aria-label={`Perfil ${p.name}${count > 0 ? `, ${count} sin leer` : ''}`}
            aria-pressed={active}
            onClick={() => selectProfile(p)}
            onDoubleClick={() => setEditing(p)}
            onContextMenu={(e) => {
              e.preventDefault()
              setMenu({ x: e.clientX, y: e.clientY, profile: p })
            }}
          >
            <ProfileIcon name={p.icon} size={19} color={p.color} />
            {count > 0 && <span className="unread-dot">{count > 99 ? '99+' : count}</span>}
          </button>
        )
      })}

      <button className="rail-btn" title="Nuevo perfil" aria-label="Nuevo perfil" onClick={() => setEditing('new')}>
        <Plus size={18} />
      </button>

      <div className="rail-spacer" />

      <button className="rail-btn" title="Ajustes" aria-label="Ajustes" onClick={() => openSettings(true)}>
        <Settings size={18} />
      </button>

      {editing && <ProfileModal profile={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      {menu && <ContextMenu x={menu.x} y={menu.y} items={menuItems(menu.profile)} onClose={() => setMenu(null)} />}
    </div>
  )
}
