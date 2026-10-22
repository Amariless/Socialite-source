import { useEffect, useState } from 'react'
import { Minus, Square, Copy, X } from 'lucide-react'
import appIcon from '../../../build/icon-256.png'

export default function TitleBar(): JSX.Element {
  const [maximized, setMaximized] = useState(false)

  useEffect(() => {
    window.socialite.isMaximized().then(setMaximized)
    return window.socialite.onMaximizedChanged(setMaximized)
  }, [])

  return (
    <div className="titlebar">
      <img src={appIcon} alt="" className="titlebar-icon" />
      <span className="titlebar-title">Socialite</span>
      <div className="titlebar-drag-spacer" />
      <div className="titlebar-controls">
        <button className="titlebar-btn" title="Minimizar" aria-label="Minimizar" onClick={() => window.socialite.minimize()}>
          <Minus size={15} />
        </button>
        <button
          className="titlebar-btn"
          title={maximized ? 'Restaurar' : 'Maximizar'}
          aria-label={maximized ? 'Restaurar' : 'Maximizar'}
          onClick={() => window.socialite.toggleMaximize()}
        >
          {maximized ? <Copy size={13} /> : <Square size={13} />}
        </button>
        <button className="titlebar-btn titlebar-btn-close" title="Cerrar" aria-label="Cerrar ventana" onClick={() => window.socialite.closeWindow()}>
          <X size={16} />
        </button>
      </div>
    </div>
  )
}
