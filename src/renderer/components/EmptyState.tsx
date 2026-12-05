import { Sparkles } from 'lucide-react'
import { useT } from '../lib/i18n'

// Sin ningún perfil (no debería ocurrir: siempre queda al menos uno).
export default function EmptyState(): JSX.Element {
  const t = useT()
  return (
    <div className="empty-state">
      <Sparkles size={30} color="var(--accent)" />
      <h2>{t('empty.noProfile.title')}</h2>
      <p>{t('empty.noProfile.desc')}</p>
    </div>
  )
}
