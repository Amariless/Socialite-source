import { useEffect, useState } from 'react'
import { useStore, useActiveProfile } from './state/store'
import TitleBar from './components/TitleBar'
import ProfileRail from './components/ProfileRail'
import ServiceSidebar from './components/ServiceSidebar'
import MainArea from './components/MainArea'
import AddServiceModal from './components/AddServiceModal'
import SettingsView from './components/SettingsView'
import CommandPalette from './components/CommandPalette'
import ConfirmDialog from './components/ConfirmDialog'
import UpdateNotice from './components/UpdateNotice'
import BookmarksModal from './components/BookmarksModal'
import ToastHost from './components/ToastHost'
import Welcome from './components/Welcome'
import { navigateHistory } from './lib/webview'
import { useLang, useT } from './lib/i18n'
import { isPrivateWindow } from './lib/privateWindow'
import { systemThemeVars } from './lib/systemTheme'
import { isHexColor, readableOn } from '../shared/browser'

export default function App(): JSX.Element {
  const t = useT()
  const lang = useLang()
  const init = useStore((s) => s.init)
  const loaded = useStore((s) => s.loaded)
  const theme = useStore((s) => s.state.settings.theme)
  const welcomeDone = useStore((s) => s.state.settings.welcomeDone)
  const addServiceOpen = useStore((s) => s.addServiceOpen)
  const openAddService = useStore((s) => s.openAddService)
  const settingsOpen = useStore((s) => s.settingsOpen)
  const openSettings = useStore((s) => s.openSettings)
  const commandPaletteOpen = useStore((s) => s.commandPaletteOpen)
  const openCommandPalette = useStore((s) => s.openCommandPalette)
  const panel = useStore((s) => s.panel)
  const setPanel = useStore((s) => s.setPanel)
  const activeProfile = useActiveProfile()

  useEffect(() => {
    init().then(() => {
      // Una ventana privada arranca en el navegador, con una pestaña privada (o la
      // dirección con la que se abrió).
      if (!isPrivateWindow) return
      const open = new URLSearchParams(window.location.search).get('open')
      useStore.getState().openNewBrowserTab(open || undefined)
    })
  }, [init])

  // Marco de la ventana: esquinas redondeadas en Linux (la ventana es transparente allí)
  // y sin borde ni esquinas mientras está maximizada.
  const [maximized, setMaximized] = useState(false)
  useEffect(() => {
    window.socialite.isMaximized().then(setMaximized)
    return window.socialite.onMaximizedChanged(setMaximized)
  }, [])
  useEffect(() => {
    const root = document.documentElement
    root.classList.toggle('round-corners', window.socialite.platform === 'linux' && !window.socialite.noCompositor)
    root.classList.toggle('window-flat', maximized)
  }, [maximized])

  // Un enlace externo abierto desde cualquier red (WhatsApp, Discord, Gmail…) llega
  // aquí y se abre como una pestaña de navegador normal, cambiando la vista principal
  // a "navegador" — igual que si lo hubieras abierto tú mismo con el botón "+".
  useEffect(() => {
    return window.socialite.onOpenBrowserTab((url, isPrivate, profileId, background) => {
      useStore.getState().openNewBrowserTab(url, { private: isPrivate, profileId, background })
    })
  }, [])

  // No leemos el contenido de las notificaciones (ver preload/webview.ts), así que no
  // hay forma real de "responder" desde ahí — pero sí podemos hacer que un clic te lleve
  // directo a la red correcta, cambiando de perfil si hace falta.
  useEffect(() => {
    return window.socialite.onRequestServiceFocus(async (profileId, instanceId) => {
      const s = useStore.getState()
      if (profileId !== s.state.settings.activeProfileId) {
        await window.socialite.setActiveProfile(profileId)
      }
      s.setActiveInstance(instanceId)
    })
  }, [])

  // Botones laterales del ratón sobre la propia interfaz (barra de pestañas, etc.).
  useEffect(() => {
    function onMouseUp(e: MouseEvent): void {
      if (e.button === 3 || e.button === 4) {
        e.preventDefault()
        navigateHistory(e.button === 3 ? 'back' : 'forward')
      }
    }
    window.addEventListener('mouseup', onMouseUp)
    return () => window.removeEventListener('mouseup', onMouseUp)
  }, [])

  useEffect(() => {
    document.documentElement.lang = lang
  }, [lang])

  useEffect(() => {
    const root = document.documentElement
    if (theme !== 'colors') {
      if (theme === 'system') root.removeAttribute('data-theme')
      else root.setAttribute('data-theme', theme)
      return
    }
    // "Colores del sistema": se piden al proceso principal y se vuelven a pedir cuando el
    // escritorio cambia de colores (llega un aviso, no se sondea).
    let applied: string[] = []
    const clear = (): void => applied.forEach((k) => root.style.removeProperty(k))
    const apply = async (): Promise<void> => {
      const { vars, dark } = systemThemeVars(await window.socialite.getSystemColors())
      clear()
      root.setAttribute('data-theme', dark ? 'dark' : 'light')
      applied = Object.keys(vars)
      for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v)
    }
    void apply()
    const off = window.socialite.onSystemColorsChanged(() => void apply())
    return () => {
      off()
      clear()
    }
  }, [theme])

  // El color elegido para el perfil activo se usa como acento en toda la interfaz
  // (borde del avatar activo, indicador de la red seleccionada, manija de la barra…).
  useEffect(() => {
    if (activeProfile) {
      document.documentElement.style.setProperty('--profile-accent', activeProfile.color)
      // El acento se oscurece un 18 % (ver --accent): el texto de los botones sobre él es blanco
      // o negro según el contraste, para que un perfil amarillo o verde no deje letras ilegibles.
      if (isHexColor(activeProfile.color)) {
        const n = parseInt(activeProfile.color.slice(1), 16)
        const dark = (v: number): string => Math.round(v * 0.82).toString(16).padStart(2, '0')
        const accent = `#${dark((n >> 16) & 255)}${dark((n >> 8) & 255)}${dark(n & 255)}`
        document.documentElement.style.setProperty('--accent-contrast', readableOn(accent))
      }
    }
  }, [activeProfile?.color])

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent): void {
      const cmd = e.ctrlKey || e.metaKey
      if (cmd && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        openCommandPalette(true)
      }
      if (cmd && e.key === ',') {
        e.preventDefault()
        openSettings(true)
      }
      // Escape ya lo maneja cada modal por su cuenta (ver useEscapeClose) — la paleta
      // de comandos, además, lo captura directo en su input.
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [openCommandPalette, openSettings])

  if (!loaded) {
    return (
      <div className="app-root">
        <TitleBar />
        <div className="app-shell" style={{ alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ color: 'var(--text-tertiary)', fontSize: 13 }}>{t('app.loading')}</div>
        </div>
      </div>
    )
  }

  return (
    <div className="app-root">
      <TitleBar />
      <div className="app-shell">
        {!isPrivateWindow && <ProfileRail />}
        <ServiceSidebar />
        <MainArea />
        {addServiceOpen && <AddServiceModal onClose={() => openAddService(false)} />}
        {settingsOpen && <SettingsView onClose={() => openSettings(false)} />}
        {commandPaletteOpen && <CommandPalette onClose={() => openCommandPalette(false)} />}
        {panel === 'bookmarks' && <BookmarksModal onClose={() => setPanel(null)} />}
        <UpdateNotice />
        <ConfirmDialog />
        <ToastHost />
      </div>
      {!welcomeDone && !isPrivateWindow && <Welcome />}
    </div>
  )
}
