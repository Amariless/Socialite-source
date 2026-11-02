import { Component, type ReactNode } from 'react'
import { AlertTriangle, RotateCw } from 'lucide-react'
import { tr } from '../lib/i18n'

interface Props {
  children: ReactNode
}

interface State {
  error: Error | null
}

// Sin esto, un error sin capturar en CUALQUIER componente (p.ej. una excepción al
// llamar a canGoBack() de un <webview> demasiado pronto) desmonta TODO el árbol de
// React — la ventana entera se queda en negro y sin responder, sin ninguna forma de
// recuperarse salvo cerrar la app a la fuerza. Con este límite, ese mismo error muestra
// una pantalla de "algo falló" con un botón para recargar, en vez de dejar la app muerta.
export default class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('[Socialite] Error sin capturar en la interfaz:', error, info.componentStack)
  }

  render(): ReactNode {
    if (this.state.error) {
      return (
        <div className="app-root">
          <div className="empty-state" style={{ height: '100vh' }}>
            <AlertTriangle size={32} color="var(--warning)" />
            <h2>{tr('error.ui.title')}</h2>
            <p>{this.state.error.message || tr('common.unknownError')}</p>
            <button className="btn btn-primary" onClick={() => location.reload()}>
              <RotateCw size={14} /> {tr('error.ui.reload')}
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}
