import { useEffect, useMemo, useState } from 'react'
import { Plus, Settings, Inbox, Globe } from 'lucide-react'
import { useStore } from '../state/store'
import type { Profile } from '../../shared/types'
import ProfileModal from './ProfileModal'
import ContextMenu, { type ContextMenuItem } from './ContextMenu'
import { ProfileIcon } from '../profileIcons'
import InboxModal from './InboxModal'

export default function ProfileRail(): JSX.Element {
  const state = useStore((s) => s.state)
  const unread = useStore((s) => s.unread)
  const setActiveInstance = useStore((s) => s.setActiveInstance)
  const openSettings = useStore((s) => s.openSettings)
  const inboxOpen = useStore((s) => s.inboxOpen)
  const openInbox = useStore((s) => s.openInbox)
  const showBrowserPanel = useStore((s) => s.showBrowserPanel)
  const mainView = useStore((s) => s.mainView)
  const setContextMenuOpen = useStore((s) => s.setContextMenuOpen)
  const [editing, setEditing] = useState<Profile | 'new' | null>(null)
  const [menu, setMenu] = useState<{ x: number; y: number; profile: Profile } | null>(null)

  useEffect(() => {
    setContextMenuOpen(menu !== null)
  }, [menu, setContextMenuOpen])

  const totalUnread = useMemo(() => Object.values(unread).reduce((sum, n) => sum + n, 0), [unread])

  const unreadByProfile = useMemo(() => {
    const map = new Map<string, number>()
    for (const p of state.profiles) {
      const total = p.services.reduce((sum, s) => sum + (unread[s.instanceId] ?? 0), 0)
      map.set(p.id, total)
    }
    return map
  }, [state.profiles, unread])

  async function selectProfile(p: Profile): Promise<void> {
    await window.socialite.setActiveProfile(p.id)
    const first = [...p.services].sort((a, b) => a.order - b.order)[0]
    setActiveInstance(first?.instanceId ?? null)
  }

  function menuItems(p: Profile): ContextMenuItem[] {
    return [
      { label: 'Cambiar nombre / icono…', onClick: () => setEditing(p) },
      {
        label: 'Eliminar perfil',
        danger: true,
        disabled: state.profiles.length <= 1,
        onClick: () => {
          if (confirm(`¿Eliminar el perfil "${p.name}" y todas sus redes conectadas? Esta acción no se puede deshacer.`)) {
            window.socialite.deleteProfile(p.id)
          }
        }
      }
    ]
  }

  return (
    <div className="profile-rail">
      {state.profiles.map((p) => {
        const count = unreadByProfile.get(p.id) ?? 0
        const active = p.id === state.settings.activeProfileId
        return (
          <button
            key={p.id}
            className={`profile-avatar${active ? ' active' : ''}`}
            style={{
              background: active ? `${p.color}2e` : `${p.color}1a`,
              borderColor: active ? p.color : 'transparent'
            }}
            title={p.name}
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

      <button className="rail-btn" title="Nuevo perfil" onClick={() => setEditing('new')}>
        <Plus size={18} />
      </button>

      <div className="rail-spacer" />

      <button className={`rail-btn${mainView === 'browser' ? ' active' : ''}`} title="Pestañas de navegador" onClick={showBrowserPanel}>
        <Globe size={18} />
      </button>

      <button className="rail-btn" title="Bandeja unificada" style={{ position: 'relative' }} onClick={() => openInbox(true)}>
        <Inbox size={18} />
        {totalUnread > 0 && <span className="rail-unread-dot" />}
      </button>

      <button className="rail-btn" title="Ajustes" onClick={() => openSettings(true)}>
        <Settings size={18} />
      </button>

      {editing && <ProfileModal profile={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      {menu && <ContextMenu x={menu.x} y={menu.y} items={menuItems(menu.profile)} onClose={() => setMenu(null)} />}
      {inboxOpen && <InboxModal onClose={() => openInbox(false)} />}
    </div>
  )
}
