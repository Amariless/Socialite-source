import { X, Inbox as InboxIcon, ArrowRight, CheckCircle2 } from 'lucide-react'
import { useStore } from '../state/store'
import { getCatalogEntry } from '../../shared/catalog'
import ServiceIcon from './ServiceIcon'
import { ProfileIcon } from '../profileIcons'

export default function InboxModal({ onClose }: { onClose: () => void }): JSX.Element {
  const state = useStore((s) => s.state)
  const unread = useStore((s) => s.unread)
  const setActiveInstance = useStore((s) => s.setActiveInstance)

  const profilesWithUnread = state.profiles
    .map((profile) => ({
      profile,
      services: [...profile.services]
        .filter((s) => (unread[s.instanceId] ?? 0) > 0)
        .sort((a, b) => (unread[b.instanceId] ?? 0) - (unread[a.instanceId] ?? 0))
    }))
    .filter((g) => g.services.length > 0)

  const totalUnread = profilesWithUnread.reduce((sum, g) => sum + g.services.reduce((s2, svc) => s2 + (unread[svc.instanceId] ?? 0), 0), 0)

  async function openChat(profileId: string, instanceId: string): Promise<void> {
    if (profileId !== state.settings.activeProfileId) {
      await window.socialite.setActiveProfile(profileId)
    }
    setActiveInstance(instanceId)
    onClose()
  }

  return (
    <div className="modal-overlay" onMouseDown={onClose}>
      <div className="modal-card" style={{ width: 560 }} onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <InboxIcon size={17} />
          <h2>Bandeja unificada{totalUnread > 0 ? ` · ${totalUnread}` : ''}</h2>
          <button className="toolbar-icon-btn" style={{ marginLeft: 'auto' }} onClick={onClose}>
            <X size={16} />
          </button>
        </div>
        <div className="modal-body">
          <div className="banner">
            <span>
              Reúne el contador de no leídos de todas tus redes y perfiles en un solo sitio. Por ahora no muestra el contenido de los mensajes: para leerlo
              con detalle, un clic te lleva directo a la conversación. (No leemos el contenido de las páginas por diseño — es lo que evita que sitios como
              WhatsApp o Discord traten a Socialite como un navegador no genuino.)
            </span>
          </div>

          {profilesWithUnread.length === 0 && (
            <div className="empty-state" style={{ padding: '40px 0' }}>
              <CheckCircle2 size={30} color="var(--success)" />
              <h2>Todo al día</h2>
              <p>No tienes mensajes ni notificaciones pendientes en ninguna red.</p>
            </div>
          )}

          {profilesWithUnread.map(({ profile, services }) => (
            <div key={profile.id} style={{ marginBottom: 18 }}>
              <div className="catalog-category" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <ProfileIcon name={profile.icon} size={13} color={profile.color} />
                {profile.name}
              </div>
              {services.map((instance) => {
                const entry = getCatalogEntry(instance.catalogId)
                if (!entry) return null
                const count = unread[instance.instanceId] ?? 0
                return (
                  <button key={instance.instanceId} className="ext-row" style={{ width: '100%', border: 'none', background: 'transparent', textAlign: 'left', cursor: 'pointer' }} onClick={() => openChat(profile.id, instance.instanceId)}>
                    <ServiceIcon service={entry} size={32} radius={9} />
                    <div className="ext-meta">
                      <div className="ext-name">{instance.customName || entry.name}</div>
                      <div className="ext-sub">{count} sin leer</div>
                    </div>
                    <span className="btn btn-secondary" style={{ pointerEvents: 'none' }}>
                      Abrir <ArrowRight size={13} />
                    </span>
                  </button>
                )
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
