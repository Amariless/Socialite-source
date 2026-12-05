import { useStore } from '../state/store'
import { getCatalogEntry } from '../../shared/catalog'
import { activeProfile } from '../state/store'

// El <webview> que se está viendo ahora mismo (red normal o pestaña de navegador). El
// contenedor de los que no se ven tiene display:none → offsetParent es null.
export function visibleWebview(): Electron.WebviewTag | null {
  const all = document.querySelectorAll<Electron.WebviewTag>('.webview-stack webview')
  for (const wv of all) {
    if (wv.offsetParent !== null) return wv
  }
  return null
}

// Permite que las páginas pidan abrir pestañas (window.open, target=_blank). Va como texto:
// con `allowpopups={true}` React no llega a escribir el atributo en el <webview> y esos
// enlaces no hacían nada.
export const ALLOW_POPUPS = { allowpopups: 'true' } as object

let lastNav = 0

// Atrás/adelante en el historial de lo que se está viendo. Lo disparan Alt+←/→, los
// botones laterales del ratón y el evento "app-command" del sistema; como alguno de
// esos caminos puede llegar duplicado, se ignora una segunda orden casi simultánea.
export function navigateHistory(dir: 'back' | 'forward'): void {
  const now = Date.now()
  if (now - lastNav < 300) return
  lastNav = now

  const s = useStore.getState()
  if (s.mainView === 'service' && s.activeInstanceId) {
    const inst = activeProfile(s.state)?.services.find((x) => x.instanceId === s.activeInstanceId)
    const entry = inst ? getCatalogEntry(inst.catalogId) : undefined
    if (entry?.embedMode === 'native') {
      window.socialite.navigateNativeView(s.activeInstanceId, dir)
      return
    }
  }
  const wv = visibleWebview()
  if (!wv) return
  try {
    if (dir === 'back' && wv.canGoBack()) wv.goBack()
    if (dir === 'forward' && wv.canGoForward()) wv.goForward()
  } catch {
    /* el webview aún no terminó de cargar */
  }
}
