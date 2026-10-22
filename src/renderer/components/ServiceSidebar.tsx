import { useEffect, useState } from 'react'
import { Plus, Search, Bell, BellOff, PanelLeftClose, PanelLeftOpen, Moon, MoonStar, Pin, PowerOff, Power, Copy, ExternalLink, LogOut, Trash2 } from 'lucide-react'
import { useStore, useActiveProfile } from '../state/store'
import { getCatalogEntry } from '../../shared/catalog'
import ServiceIcon from './ServiceIcon'
import ContextMenu, { type ContextMenuItem } from './ContextMenu'
import type { CatalogService, DarkMode, ServiceInstance } from '../../shared/types'
import { ProfileIcon } from '../profileIcons'

const MIN_WIDTH = 200
const MAX_WIDTH = 440
const COLLAPSED_WIDTH = 60

export default function ServiceSidebar(): JSX.Element {
  const profile = useActiveProfile()
  const savedWidth = useStore((s) => s.state.settings.sidebarWidth)
  const collapsed = useStore((s) => s.state.settings.sidebarCollapsed)
  const activeInstanceId = useStore((s) => s.activeInstanceId)
  // Mientras se está viendo el panel de pestañas de navegador, ninguna red debe verse
  // "seleccionada" en la barra lateral — no es la que está en pantalla.
  const isBrowserView = useStore((s) => s.mainView === 'browser')
  const setActiveInstance = useStore((s) => s.setActiveInstance)
  const closeService = useStore((s) => s.closeService)
  const openNewBrowserTab = useStore((s) => s.openNewBrowserTab)
  const openAddService = useStore((s) => s.openAddService)
  const openCommandPalette = useStore((s) => s.openCommandPalette)
  const setSidebarResizing = useStore((s) => s.setSidebarResizing)
  const setContextMenuOpen = useStore((s) => s.setContextMenuOpen)
  const confirmAction = useStore((s) => s.confirmAction)

  const [menu, setMenu] = useState<{ x: number; y: number; instance: ServiceInstance } | null>(null)
  const [dragId, setDragId] = useState<string | null>(null)
  const [width, setWidth] = useState(savedWidth || 256)
  const [isResizing, setIsResizing] = useState(false)

  useEffect(() => {
    if (!isResizing) setWidth(savedWidth || 256)
  }, [savedWidth, isResizing])

  useEffect(() => {
    setContextMenuOpen(menu !== null)
  }, [menu, setContextMenuOpen])

  // El redimensionado usa un overlay a pantalla completa (en vez de escuchar
  // mousemove/mouseup en window) porque el <webview> corre en su propio proceso: en
  // cuanto el cursor pasa por encima suyo, esos eventos dejan de llegar a la ventana
  // principal y el arrastre se queda "pegado". El overlay, al estar por delante en el
  // apilamiento, intercepta el ratón todo el tiempo mientras se arrastra.
  function onResizeMove(e: React.MouseEvent): void {
    const next = Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, e.clientX - 76 /* ancho del riel de perfiles */))
    setWidth(next)
  }

  function startResize(): void {
    setIsResizing(true)
    setSidebarResizing(true)
  }

  function endResize(): void {
    setIsResizing(false)
    setSidebarResizing(false)
    setWidth((w) => {
      window.socialite.updateSettings({ sidebarWidth: w })
      return w
    })
  }

  if (!profile) return <div className="sidebar" />

  const services = [...profile.services].sort((a, b) => a.order - b.order)

  async function reorder(fromId: string, toId: string): Promise<void> {
    if (!profile || fromId === toId) return
    const ids = services.map((s) => s.instanceId)
    const from = ids.indexOf(fromId)
    const to = ids.indexOf(toId)
    ids.splice(to, 0, ids.splice(from, 1)[0])
    await window.socialite.reorderServices(profile.id, ids)
  }

  // Alternativa de teclado al arrastre: Alt+↑ / Alt+↓ sobre una red la mueve en la lista.
  async function moveBy(instanceId: string, delta: number): Promise<void> {
    if (!profile) return
    const ids = services.map((x) => x.instanceId)
    const from = ids.indexOf(instanceId)
    const to = from + delta
    if (from < 0 || to < 0 || to >= ids.length) return
    ids.splice(to, 0, ids.splice(from, 1)[0])
    await window.socialite.reorderServices(profile.id, ids)
  }

  function openMenuFor(e: React.MouseEvent, instance: ServiceInstance): void {
    e.preventDefault()
    setMenu({ x: e.clientX, y: e.clientY, instance })
  }

  function menuItems(instance: ServiceInstance): ContextMenuItem[] {
    const entry = getCatalogEntry(instance.catalogId)
    const dark = instance.darkMode ?? 'off'
    const setDark = (darkMode: DarkMode): Promise<unknown> => window.socialite.updateService(profile.id, instance.instanceId, { darkMode })
    return [
      {
        label: instance.notificationsEnabled ? 'Silenciar notificaciones' : 'Activar notificaciones',
        icon: instance.notificationsEnabled ? BellOff : Bell,
        onClick: () => window.socialite.updateService(profile.id, instance.instanceId, { notificationsEnabled: !instance.notificationsEnabled })
      },
      {
        label: 'Modo oscuro (si el sitio lo tiene)',
        icon: Moon,
        checked: dark === 'auto',
        separatorBefore: true,
        onClick: () => setDark(dark === 'auto' ? 'off' : 'auto')
      },
      {
        label: 'Forzar modo oscuro (invertir colores)',
        icon: MoonStar,
        checked: dark === 'force',
        onClick: () => setDark(dark === 'force' ? 'off' : 'force')
      },
      {
        label: instance.keepAlive ? 'Dejar de mantener siempre activa' : 'Mantener siempre activa (cargar al abrir)',
        icon: instance.keepAlive ? PowerOff : Pin,
        checked: !!instance.keepAlive,
        onClick: () => window.socialite.updateService(profile.id, instance.instanceId, { keepAlive: !instance.keepAlive })
      },
      {
        label: 'Duplicar en pestaña de navegador',
        icon: Copy,
        separatorBefore: true,
        onClick: () => entry && openNewBrowserTab(entry.url)
      },
      {
        label: 'Abrir en el navegador del sistema',
        icon: ExternalLink,
        onClick: () => entry && window.socialite.openExternal(entry.url)
      },
      {
        label: 'Descargar de memoria',
        icon: Power,
        separatorBefore: true,
        onClick: () => closeService(instance.instanceId)
      },
      {
        label: 'Cerrar sesión / borrar datos',
        icon: LogOut,
        onClick: async () => {
          if (!entry) return
          const ok = await confirmAction({
            title: `¿Cerrar sesión en ${entry.name}?`,
            message: 'Se borrarán los datos de sesión de esta red en este perfil. Tendrás que iniciar sesión de nuevo.',
            confirmLabel: 'Borrar datos',
            danger: true
          })
          if (ok) window.socialite.clearServiceData(profile.id, instance.instanceId, entry.url)
        }
      },
      {
        label: 'Quitar de este perfil',
        icon: Trash2,
        danger: true,
        onClick: () => {
          if (activeInstanceId === instance.instanceId) setActiveInstance(null)
          window.socialite.removeService(profile.id, instance.instanceId)
        }
      }
    ]
  }

  function toggleCollapsed(): void {
    window.socialite.updateSettings({ sidebarCollapsed: !collapsed })
  }

  return (
    <div className={`sidebar${collapsed ? ' collapsed' : ''}${isResizing ? ' resizing' : ''}`} style={{ width: collapsed ? COLLAPSED_WIDTH : width }}>
      <div className="sidebar-header">
        <div className="sidebar-profile-name">
          <ProfileIcon name={profile.icon} size={17} color={profile.color} />
          <span>{profile.name}</span>
        </div>
        <button
          className="toolbar-icon-btn sidebar-collapse-btn"
          title={collapsed ? 'Expandir panel' : 'Colapsar panel'}
          aria-label={collapsed ? 'Expandir panel' : 'Colapsar panel'}
          aria-pressed={collapsed}
          onClick={toggleCollapsed}
        >
          {collapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
        </button>
      </div>

      <button className="sidebar-search" title="Buscar" aria-label="Buscar" onClick={() => openCommandPalette(true)}>
        <Search size={14} style={{ flexShrink: 0 }} />
        <span className="sb-label">Buscar</span>
        <kbd className="sb-label">Ctrl K</kbd>
      </button>

      <div className="service-list">
        {services.map((instance) => {
          const entry = getCatalogEntry(instance.catalogId)
          if (!entry) return null
          const isSelected = !isBrowserView && instance.instanceId === activeInstanceId
          return (
            <ServiceItem
              key={instance.instanceId}
              instance={instance}
              entry={entry}
              collapsed={collapsed}
              selected={isSelected}
              onSelect={() => setActiveInstance(instance.instanceId)}
              onClose={() => closeService(instance.instanceId)}
              onMenu={(e) => openMenuFor(e, instance)}
              onDragStart={() => setDragId(instance.instanceId)}
              onDrop={() => dragId && reorder(dragId, instance.instanceId)}
              onMove={(delta) => moveBy(instance.instanceId, delta)}
            />
          )
        })}
      </div>

      <div className="sidebar-footer">
        <button className="btn-add-service" title="Añadir red social" aria-label="Añadir red social" onClick={() => openAddService(true)}>
          <Plus size={15} style={{ flexShrink: 0 }} />
          <span className="sb-label">Añadir red social</span>
        </button>
      </div>

      {!collapsed && <div className="sidebar-resize-handle" onMouseDown={startResize} />}

      {isResizing && (
        <div
          className="resize-overlay"
          onMouseMove={onResizeMove}
          onMouseUp={endResize}
          onMouseLeave={endResize}
        />
      )}

      {menu && <ContextMenu x={menu.x} y={menu.y} items={menuItems(menu.instance)} onClose={() => setMenu(null)} />}
    </div>
  )
}

function ServiceItem({
  instance,
  entry,
  collapsed,
  selected,
  onSelect,
  onClose,
  onMenu,
  onDragStart,
  onDrop,
  onMove
}: {
  instance: ServiceInstance
  entry: CatalogService
  collapsed: boolean
  selected: boolean
  onSelect: () => void
  onClose: () => void
  onMenu: (e: React.MouseEvent) => void
  onDragStart: () => void
  onDrop: () => void
  onMove: (delta: number) => void
}): JSX.Element {
  // Cada fila escucha solo SU contador: un mensaje nuevo en una red ya no vuelve a
  // renderizar toda la barra lateral.
  const count = useStore((s) => s.unread[instance.instanceId] ?? 0)
  const name = instance.customName || entry.name
  return (
    <button
      draggable
      onDragStart={onDragStart}
      onDragOver={(e) => e.preventDefault()}
      onDrop={onDrop}
      className={`service-item${selected ? ' active' : ''}`}
      title={collapsed ? name : undefined}
      aria-label={`${name}${count > 0 ? `, ${count} sin leer` : ''}`}
      aria-current={selected ? 'page' : undefined}
      onClick={onSelect}
      onKeyDown={(e) => {
        if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
          e.preventDefault()
          onMove(e.key === 'ArrowUp' ? -1 : 1)
        }
      }}
      // Clic con la rueda del ratón mata el proceso de esa red (se descarga de
      // memoria), sin necesidad de abrir el menú contextual. Frenamos el botón
      // central también en mousedown para que Chromium no entre en modo
      // autodesplazamiento antes de que llegue el auxclick.
      onMouseDown={(e) => {
        if (e.button === 1) e.preventDefault()
      }}
      onAuxClick={(e) => {
        if (e.button === 1) {
          e.preventDefault()
          onClose()
        }
      }}
      onContextMenu={onMenu}
    >
      <span style={{ position: 'relative', display: 'flex', flexShrink: 0 }}>
        <ServiceIcon service={entry} />
        {collapsed && count > 0 && <span className="service-badge-dot">{count > 9 ? '9+' : count}</span>}
      </span>
      <span className="service-name sb-label">{name}</span>
      {!instance.notificationsEnabled && <BellOff size={13} className="sb-label" style={{ color: 'var(--text-tertiary)', flexShrink: 0 }} />}
      {count > 0 && <span className="service-badge sb-label" aria-hidden="true">{count > 99 ? '99+' : count}</span>}
    </button>
  )
}
