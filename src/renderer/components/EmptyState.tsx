import { Sparkles, Plus, Users } from 'lucide-react'
import { useStore } from '../state/store'
import { useT } from '../lib/i18n'

export default function EmptyState({ kind }: { kind: 'no-profile' | 'no-service' | 'no-selection' }): JSX.Element {
  const openAddService = useStore((s) => s.openAddService)
  const t = useT()

  if (kind === 'no-profile') {
    return (
      <div className="empty-state">
        <Sparkles size={30} color="var(--accent)" />
        <h2>{t('empty.noProfile.title')}</h2>
        <p>{t('empty.noProfile.desc')}</p>
      </div>
    )
  }

  if (kind === 'no-selection') {
    return (
      <div className="empty-state">
        <Users size={30} color="var(--accent)" />
        <h2>{t('empty.noSelection.title')}</h2>
        <p>{t('empty.noSelection.desc')}</p>
      </div>
    )
  }

  return (
    <div className="empty-state">
      <Sparkles size={30} color="var(--accent)" />
      <h2>{t('empty.emptyProfile.title')}</h2>
      <p>{t('empty.emptyProfile.desc')}</p>
      <button className="btn btn-primary" onClick={() => openAddService(true)}>
        <Plus size={15} /> {t('empty.emptyProfile.button')}
      </button>
    </div>
  )
}
