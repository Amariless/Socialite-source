import { useEffect, useState } from 'react'
import { X, Settings2, Users, BellRing, Puzzle, ShieldCheck, Info, Plus, Trash2, Download, Upload, FolderInput } from 'lucide-react'
import { useStore } from '../state/store'
import { getCatalogEntry } from '../../shared/catalog'
import Switch from './Switch'
import ProfileModal from './ProfileModal'
import DetectExtensionsModal from './DetectExtensionsModal'
import type { InstalledExtension, Profile } from '../../shared/types'
import { ProfileIcon } from '../profileIcons'

type Tab = 'general' | 'profiles' | 'notifications' | 'extensions' | 'privacy' | 'about'

const TABS: { id: Tab; label: string; icon: typeof Settings2 }[] = [
  { id: 'general', label: 'General', icon: Settings2 },
  { id: 'profiles', label: 'Perfiles', icon: Users },
  { id: 'notifications', label: 'Notificaciones', icon: BellRing },
  { id: 'extensions', label: 'Extensiones', icon: Puzzle },
  { id: 'privacy', label: 'Privacidad', icon: ShieldCheck },
  { id: 'about', label: 'Acerca de', icon: Info }
]

export default function SettingsModal({ onClose }: { onClose: () => void }): JSX.Element {
  const [tab, setTab] = useState<Tab>('general')

  return (
    <div className="modal-overlay" onMouseDown={onClose}>
      <div className="modal-card" style={{ width: 800 }} onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>Ajustes</h2>
          <button className="toolbar-icon-btn" style={{ marginLeft: 'auto' }} onClick={onClose}>
            <X size={16} />
          </button>
        </div>
        <div className="settings-layout">
          <div className="settings-nav">
            {TABS.map((t) => (
              <button key={t.id} className={`settings-nav-btn${tab === t.id ? ' active' : ''}`} onClick={() => setTab(t.id)}>
                <t.icon size={15} />
                {t.label}
              </button>
            ))}
          </div>
          <div className="settings-panel">
            {tab === 'general' && <GeneralTab />}
            {tab === 'profiles' && <ProfilesTab />}
            {tab === 'notifications' && <NotificationsTab />}
            {tab === 'extensions' && <ExtensionsTab />}
            {tab === 'privacy' && <PrivacyTab />}
            {tab === 'about' && <AboutTab />}
          </div>
        </div>
      </div>
    </div>
  )
}

function Row({ label, desc, children }: { label: string; desc?: string; children: React.ReactNode }): JSX.Element {
  return (
    <div className="settings-row">
      <div>
        <div className="settings-row-label">{label}</div>
        {desc && <div className="settings-row-desc">{desc}</div>}
      </div>
      {children}
    </div>
  )
}

function GeneralTab(): JSX.Element {
  const settings = useStore((s) => s.state.settings)

  async function update(patch: Partial<typeof settings>): Promise<void> {
    await window.socialite.updateSettings(patch)
  }

  return (
    <div>
      <h3>General</h3>
      <p className="section-desc">Comportamiento de la aplicación.</p>

      <Row label="Tema" desc="Claro, oscuro o seguir el sistema operativo.">
        <select value={settings.theme} onChange={(e) => update({ theme: e.target.value as typeof settings.theme })}>
          <option value="system">Sistema</option>
          <option value="light">Claro</option>
          <option value="dark">Oscuro</option>
        </select>
      </Row>

      <Row label="Iniciar con el sistema" desc="Abre Socialite automáticamente al encender el equipo (minimizado).">
        <Switch on={settings.startAtLogin} onChange={(v) => update({ startAtLogin: v })} />
      </Row>

      <Row label="Minimizar a la bandeja" desc="El botón de minimizar oculta la ventana en vez de mostrarla en la barra de tareas.">
        <Switch on={settings.minimizeToTray} onChange={(v) => update({ minimizeToTray: v })} />
      </Row>

      <Row label="Cerrar a la bandeja" desc="El botón de cerrar mantiene Socialite corriendo en segundo plano para no perder notificaciones.">
        <Switch on={settings.closeToTray} onChange={(v) => update({ closeToTray: v })} />
      </Row>

      <Row label="Corrector ortográfico" desc="Subrayar errores al escribir dentro de las redes sociales. Requiere reiniciar la app.">
        <Switch on={settings.spellcheck} onChange={(v) => update({ spellcheck: v })} />
      </Row>

      <Row label="Copia de seguridad" desc="Exporta o importa tus perfiles, redes y ajustes como un archivo .json.">
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn btn-secondary" onClick={() => window.socialite.exportConfig()}>
            <Upload size={14} /> Exportar
          </button>
          <button className="btn btn-secondary" onClick={() => window.socialite.importConfig()}>
            <Download size={14} /> Importar
          </button>
        </div>
      </Row>
    </div>
  )
}

function ProfilesTab(): JSX.Element {
  const profiles = useStore((s) => s.state.profiles)
  const [editing, setEditing] = useState<Profile | 'new' | null>(null)

  return (
    <div>
      <h3>Perfiles</h3>
      <p className="section-desc">Agrupa tus redes por contexto: personal, trabajo, proyectos… cada uno con sesiones totalmente separadas.</p>

      {profiles.map((p) => (
        <div className="ext-row" key={p.id}>
          <div className="ext-icon" style={{ background: `${p.color}22`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <ProfileIcon name={p.icon} size={16} color={p.color} />
          </div>
          <div className="ext-meta">
            <div className="ext-name">{p.name}</div>
            <div className="ext-sub">{p.services.length} red{p.services.length === 1 ? '' : 'es'} conectada{p.services.length === 1 ? '' : 's'}</div>
          </div>
          <button className="btn btn-ghost" onClick={() => setEditing(p)}>
            Editar
          </button>
        </div>
      ))}

      <button className="btn-add-service" style={{ marginTop: 12 }} onClick={() => setEditing('new')}>
        <Plus size={15} /> Nuevo perfil
      </button>

      {editing && <ProfileModal profile={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </div>
  )
}

function NotificationsTab(): JSX.Element {
  const state = useStore((s) => s.state)
  const settings = state.settings

  async function update(patch: Partial<typeof settings>): Promise<void> {
    await window.socialite.updateSettings(patch)
  }

  async function updateDnd(patch: Partial<typeof settings.dnd>): Promise<void> {
    await window.socialite.updateSettings({ dnd: { ...settings.dnd, ...patch } })
  }

  return (
    <div>
      <h3>Notificaciones</h3>
      <p className="section-desc">Controla qué redes pueden avisarte y cuándo.</p>

      <Row label="Notificaciones activadas" desc="Interruptor maestro: si está apagado, ninguna red mostrará notificaciones.">
        <Switch on={settings.globalNotifications} onChange={(v) => update({ globalNotifications: v })} />
      </Row>

      <Row label="Sonido" desc="Reproducir sonido con las notificaciones (según lo permita cada sitio).">
        <Switch on={settings.soundEnabled} onChange={(v) => update({ soundEnabled: v })} />
      </Row>

      <Row label="No molestar" desc="Silencia todas las notificaciones durante un horario fijo.">
        <Switch on={settings.dnd.enabled} onChange={(v) => updateDnd({ enabled: v })} />
      </Row>

      {settings.dnd.enabled && (
        <Row label="Horario" desc="De inicio a fin, puede cruzar la medianoche.">
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <input className="text-input" type="time" value={settings.dnd.start} onChange={(e) => updateDnd({ start: e.target.value })} />
            <span style={{ color: 'var(--text-tertiary)' }}>–</span>
            <input className="text-input" type="time" value={settings.dnd.end} onChange={(e) => updateDnd({ end: e.target.value })} />
          </div>
        </Row>
      )}

      <div className="catalog-category" style={{ marginTop: 20 }}>
        Por red social
      </div>
      {state.profiles.map((profile) => (
        <div key={profile.id} style={{ marginBottom: 10 }}>
          <div className="settings-row-desc" style={{ margin: '10px 0 2px', display: 'flex', alignItems: 'center', gap: 6 }}>
            <ProfileIcon name={profile.icon} size={13} color={profile.color} />
            {profile.name}
          </div>
          {profile.services.length === 0 && <div className="settings-row-desc">Sin redes en este perfil.</div>}
          {profile.services.map((instance) => {
            const entry = getCatalogEntry(instance.catalogId)
            if (!entry) return null
            return (
              <Row key={instance.instanceId} label={instance.customName || entry.name}>
                <Switch
                  on={instance.notificationsEnabled}
                  onChange={(v) => window.socialite.updateService(profile.id, instance.instanceId, { notificationsEnabled: v })}
                />
              </Row>
            )
          })}
        </div>
      ))}
    </div>
  )
}

function ExtensionsTab(): JSX.Element {
  const [extensionsList, setExtensionsList] = useState<InstalledExtension[]>([])
  const [detectOpen, setDetectOpen] = useState(false)

  async function refresh(): Promise<void> {
    setExtensionsList(await window.socialite.listExtensions())
  }

  useEffect(() => {
    refresh()
  }, [])

  return (
    <div>
      <h3>Extensiones</h3>
      <p className="section-desc">Instala bloqueadores de anuncios y otras extensiones dentro de cada red social embebida.</p>

      <div className="banner">
        <span>
          Socialite ejecuta cada red en un motor Chromium, así que las extensiones de Chrome/Edge/Brave funcionan de forma nativa. Las de Firefox comparten el
          mismo estándar (WebExtensions) y muchas también funcionan, pero es soporte experimental: las que usan APIs exclusivas de Firefox pueden fallar.
        </span>
      </div>

      <div style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
        <button className="btn btn-primary" onClick={() => setDetectOpen(true)}>
          <Puzzle size={14} /> Detectar instaladas
        </button>
        <button
          className="btn btn-secondary"
          onClick={async () => {
            const res = await window.socialite.addUnpackedExtension()
            if (res) refresh()
          }}
        >
          <FolderInput size={14} /> Cargar carpeta (Chrome)
        </button>
        <button
          className="btn btn-secondary"
          onClick={async () => {
            const res = await window.socialite.addXpiExtension()
            if (res) refresh()
          }}
        >
          <FolderInput size={14} /> Cargar .xpi (Firefox)
        </button>
      </div>

      {extensionsList.length === 0 && <p className="section-desc">Todavía no has instalado ninguna extensión.</p>}

      {extensionsList.map((ext) => (
        <div className="ext-row" key={ext.id}>
          {ext.iconPath ? <img className="ext-icon" src={ext.iconPath} alt="" /> : <div className="ext-icon" />}
          <div className="ext-meta">
            <div className="ext-name">{ext.name}</div>
            <div className="ext-sub">
              v{ext.version} {ext.sourceBrowser ? `· ${ext.sourceBrowser}` : ''}
            </div>
          </div>
          {ext.sourceBrowser === 'Firefox' && <span className="pill firefox">experimental</span>}
          <Switch on={ext.enabled} onChange={async (v) => { await window.socialite.toggleExtension(ext.id, v); refresh() }} />
          <button
            className="toolbar-icon-btn"
            title="Eliminar"
            onClick={async () => {
              await window.socialite.removeExtension(ext.id)
              refresh()
            }}
          >
            <Trash2 size={14} />
          </button>
        </div>
      ))}

      {detectOpen && <DetectExtensionsModal onClose={() => setDetectOpen(false)} onImported={refresh} />}
    </div>
  )
}

function PrivacyTab(): JSX.Element {
  const settings = useStore((s) => s.state.settings)

  return (
    <div>
      <h3>Privacidad</h3>
      <p className="section-desc">Cada red social vive en su propia sesión aislada por perfil: cookies, almacenamiento e inicio de sesión no se comparten entre perfiles ni entre redes.</p>

      <Row label="Bloquear rastreadores conocidos" desc="Bloquea peticiones a una lista de dominios de publicidad/analítica de terceros (no afecta al propio sitio).">
        <Switch on={settings.blockTrackers} onChange={(v) => window.socialite.updateSettings({ blockTrackers: v })} />
      </Row>

      <Row label="Datos de sesión" desc="Para borrar el inicio de sesión de una red concreta, haz clic derecho sobre ella en la barra lateral.">
        <span />
      </Row>
    </div>
  )
}

function AboutTab(): JSX.Element {
  return (
    <div>
      <h3>Acerca de Socialite</h3>
      <p className="section-desc">Versión 0.1.0</p>
      <p style={{ fontSize: 13, lineHeight: 1.6, color: 'var(--text-secondary)' }}>
        Todas tus redes sociales, correo y mensajería en una sola app de escritorio nativa — organizadas por perfiles, cada uno con sesiones completamente
        aisladas, notificaciones configurables por red y soporte para extensiones tipo bloqueador de anuncios.
      </p>
      <p style={{ fontSize: 11.5, color: 'var(--text-tertiary)', marginTop: 16 }}>
        Los iconos a color de los perfiles usan el set "flat-color-icons" de Icons8, licenciado bajo MIT.
      </p>
    </div>
  )
}
