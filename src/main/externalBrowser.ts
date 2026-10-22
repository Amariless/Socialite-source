import { app, dialog } from 'electron'
import { join } from 'path'
import { existsSync } from 'fs'
import { spawn } from 'child_process'
import store from './store'
import { getSettings } from './settings'
import { detectInstalledBrowsers } from './browserDetect'
import { safeHttpUrl } from './urls'

// Google (y Microsoft) bloquean el inicio de sesión dentro de navegadores embebidos
// como Electron — es una política antiphishing deliberada, no algo que se arregle
// imitando mejor a Chrome. La única forma legítima de que acepten el login es que sea
// un navegador de verdad. Por eso, para esto en concreto, lanzamos un navegador
// Chromium real instalado en el sistema (Brave, Chrome, Edge...) en "modo app" (sin
// barra de direcciones ni pestañas, como si fuera una ventana nativa más), con un
// perfil propio por cada perfil de Socialite — así la sesión de Google queda guardada
// y compartida dentro de ese mismo perfil, sin tocar tu navegador normal para nada.
export function resolveExternalBrowserPath(): string | null {
  const configured = getSettings().externalBrowserPath
  if (configured && existsSync(configured)) return configured
  return detectInstalledBrowsers()[0]?.path ?? null
}

export function launchAppModeBrowser(profileId: string, rawUrl: string): void {
  const url = safeHttpUrl(rawUrl)
  // El id de perfil acaba en una ruta del disco: solo vale uno que de verdad exista.
  if (!url || !store.get('profiles').some((p) => p.id === profileId)) return
  const browserPath = resolveExternalBrowserPath()
  if (!browserPath) {
    dialog.showErrorBox(
      'No encontré ningún navegador',
      'No detecté Chrome, Brave, Edge, Vivaldi, Opera ni Chromium instalados. Instala uno, o elegilo a mano en Ajustes → General.'
    )
    return
  }
  const profileDir = join(app.getPath('userData'), 'external-browser-profiles', profileId)
  const child = spawn(browserPath, [`--app=${url}`, `--user-data-dir=${profileDir}`], { detached: true, stdio: 'ignore' })
  child.unref()
}
