import { Sparkles, Plus, Users } from 'lucide-react'
import { useStore } from '../state/store'

export default function EmptyState({ kind }: { kind: 'no-profile' | 'no-service' | 'no-selection' }): JSX.Element {
  const openAddService = useStore((s) => s.openAddService)

  if (kind === 'no-profile') {
    return (
      <div className="empty-state">
        <Sparkles size={30} color="var(--accent)" />
        <h2>Crea tu primer perfil</h2>
        <p>Usa el botón "+" de la barra lateral izquierda para empezar.</p>
      </div>
    )
  }

  if (kind === 'no-selection') {
    return (
      <div className="empty-state">
        <Users size={30} color="var(--accent)" />
        <h2>Selecciona una red social</h2>
        <p>Elige una red de la barra lateral para empezar.</p>
      </div>
    )
  }

  return (
    <div className="empty-state">
      <Sparkles size={30} color="var(--accent)" />
      <h2>Este perfil está vacío</h2>
      <p>Añade WhatsApp, Telegram, Instagram y todas las redes que quieras tener a mano en este perfil.</p>
      <button className="btn btn-primary" onClick={() => openAddService(true)}>
        <Plus size={15} /> Añadir red social
      </button>
    </div>
  )
}
