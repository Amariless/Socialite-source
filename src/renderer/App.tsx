import { useEffect } from 'react'
import { useStore, useActiveProfile } from './state/store'
import TitleBar from './components/TitleBar'
import ProfileRail from './components/ProfileRail'
import ServiceSidebar from './components/ServiceSidebar'
import MainArea from './components/MainArea'
import AddServiceModal from './components/AddServiceModal'
import SettingsModal from './components/SettingsModal'
import CommandPalette from './components/CommandPalette'

export default function App(): JSX.Element {
  const init = useStore((s) => s.init)
  const loaded = useStore((s) => s.loaded)
  const theme = useStore((s) => s.state.settings.theme)
  const addServiceOpen = useStore((s) => s.addServiceOpen)
  const openAddService = useStore((s) => s.openAddService)
  const settingsOpen = useStore((s) => s.settingsOpen)
  const openSettings = useStore((s) => s.openSettings)
  const commandPaletteOpen = useStore((s) => s.commandPaletteOpen)
  const openCommandPalette = useStore((s) => s.openCommandPalette)
  const activeProfile = useActiveProfile()

  useEffect(() => {
    init()
  }, [init])

  useEffect(() => {
    if (theme === 'system') {
      document.documentElement.removeAttribute('data-theme')
    } else {
      document.documentElement.setAttribute('data-theme', theme)
    }
  }, [theme])

  // El color elegido para el perfil activo se usa como acento en toda la interfaz
  // (borde del avatar activo, indicador de la red seleccionada, manija de la barra…).
  useEffect(() => {
    if (activeProfile) {
      document.documentElement.style.setProperty('--profile-accent', activeProfile.color)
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
      if (e.key === 'Escape') {
        openCommandPalette(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [openCommandPalette, openSettings])

  if (!loaded) {
    return (
      <div className="app-root">
        <TitleBar />
        <div className="app-shell" style={{ alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ color: 'var(--text-tertiary)', fontSize: 13 }}>Cargando Socialite…</div>
        </div>
      </div>
    )
  }

  return (
    <div className="app-root">
      <TitleBar />
      <div className="app-shell">
        <ProfileRail />
        <ServiceSidebar />
        <MainArea />
        {addServiceOpen && <AddServiceModal onClose={() => openAddService(false)} />}
        {settingsOpen && <SettingsModal onClose={() => openSettings(false)} />}
        {commandPaletteOpen && <CommandPalette onClose={() => openCommandPalette(false)} />}
      </div>
    </div>
  )
}
