import { Settings2 } from 'lucide-react'
import { useStore } from '../state/store'
import { useT } from '../lib/i18n'
import { useEscapeClose } from '../hooks/useEscapeClose'
import ExtensionItem from './ExtensionItem'

// Las extensiones a un clic de la barra de dirección: activar, desactivar y elegir en
// qué redes se usa cada una.
export default function ExtensionsPanel({ onClose }: { onClose: () => void }): JSX.Element {
  const t = useT()
  useEscapeClose(onClose)
  const extensions = useStore((s) => s.state.extensions)
  const openSettings = useStore((s) => s.openSettings)

  return (
    <>
      <div className="context-menu-backdrop" onMouseDown={onClose} />
      <div className="downloads-panel ext-panel" role="dialog" aria-label={t('ext.panel.title')}>
        <div className="downloads-head">
          <strong>{t('ext.panel.title')}</strong>
        </div>
        {extensions.length === 0 && <div className="downloads-empty">{t('ext.panel.empty')}</div>}
        <div className="downloads-list">
          {extensions.map((ext) => (
            <ExtensionItem key={ext.id} ext={ext} />
          ))}
        </div>
        <button
          className="ext-panel-manage"
          onClick={() => {
            onClose()
            openSettings(true, 'extensions')
          }}
        >
          <Settings2 size={14} /> {t('ext.panel.manage')}
        </button>
      </div>
    </>
  )
}

