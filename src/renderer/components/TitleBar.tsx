import { useEffect, useState } from 'react'
import { Minus, Square, Copy, X, EyeOff } from 'lucide-react'
import appIcon from '../../../build/icon-256.png'
import TabStrip from './TabStrip'
import { useT } from '../lib/i18n'
import { isPrivateWindow } from '../lib/privateWindow'

export default function TitleBar(): JSX.Element {
  const t = useT()
  const [maximized, setMaximized] = useState(false)

  useEffect(() => {
    window.socialite.isMaximized().then(setMaximized)
    return window.socialite.onMaximizedChanged(setMaximized)
  }, [])

  return (
    <div className="titlebar">
      {/* Ocupa lo mismo que el riel y el panel: las pestañas empiezan sobre el contenido. */}
      <div className="titlebar-brand">
        {isPrivateWindow ? (
          <span className="titlebar-private">
            <EyeOff size={16} /> {t('private.window.badge')}
          </span>
        ) : (
          <>
            <img src={appIcon} alt="" className="titlebar-icon" />
            <span className="titlebar-title">Socialite</span>
          </>
        )}
      </div>
      <TabStrip />
      <div className="titlebar-drag-spacer" />
      <div className="titlebar-controls">
        <button className="titlebar-btn" title={t('titlebar.minimize')} aria-label={t('titlebar.minimize')} onClick={() => window.socialite.minimize()}>
          <Minus size={15} />
        </button>
        <button
          className="titlebar-btn"
          title={maximized ? t('titlebar.restore') : t('titlebar.maximize')}
          aria-label={maximized ? t('titlebar.restore') : t('titlebar.maximize')}
          onClick={() => window.socialite.toggleMaximize()}
        >
          {maximized ? <Copy size={13} /> : <Square size={13} />}
        </button>
        <button className="titlebar-btn titlebar-btn-close" title={t('common.close')} aria-label={t('titlebar.close')} onClick={() => window.socialite.closeWindow()}>
          <X size={16} />
        </button>
      </div>
    </div>
  )
}
