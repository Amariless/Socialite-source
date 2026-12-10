import { useEffect, useRef, useState } from 'react'
import { Plus, Search, Bell, BellOff, PanelLeftClose, PanelLeftOpen, Eraser, Moon, MoonStar, Pin, PowerOff, Power, Copy, ExternalLink, LogOut, Trash2, Paintbrush, FolderPlus, Folder, FolderMinus, ChevronDown, Pencil } from 'lucide-react'
import { useStore, useActiveProfile } from '../state/store'
import { getCatalogEntry } from '../../shared/catalog'
import ServiceIcon from './ServiceIcon'
import ContextMenu, { type ContextMenuItem } from './ContextMenu'
import TextDialog from './TextDialog'
import { displayOrder, groupNames, sidebarBlocks } from '../../shared/groups'
import { MAX_CUSTOM_CSS, MAX_GROUP_NAME } from '../../shared/types'
import type { CatalogService, DarkMode, ServiceInstance } from '../../shared/types'
import { useT, profileLabel } from '../lib/i18n'

const MIN_WIDTH = 200
const MAX_WIDTH = 440
const COLLAPSED_WIDTH = 60
// Debe coincidir con --rail-w de global.css.
const RAIL_WIDTH = 64

// Grupos plegados (solo es cómo se ve la barra: se recuerda en este equipo).
const COLLAPSED_KEY = 'socialite.collapsedGroups'

function readCollapsedGroups(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(COLLAPSED_KEY) ?? '[]')
    return Array.isArray(saved) ? saved.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

type Dialog = { kind: 'css' | 'group'; instance: ServiceInstance } | { kind: 'rename'; group: string }

export default function ServiceSidebar(): JSX.Element {
  const t = useT()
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
  const [groupMenu, setGroupMenu] = useState<{ x: number; y: number; group: string } | null>(null)
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [closedGroups, setClosedGroups] = useState(readCollapsedGroups)
  const unread = useStore((s) => s.unread)
  const [width, setWidth] = useState(savedWidth || 256)
  const [isResizing, setIsResizing] = useState(false)

  useEffect(() => {
    if (!isResizing) setWidth(savedWidth || 256)
  }, [savedWidth, isResizing])

  useEffect(() => {
    // Menús y ventanas: las vistas nativas (Outlook) se ocultan para no taparlos.
    setContextMenuOpen(menu !== null || groupMenu !== null || dialog !== null)
  }, [menu, groupMenu, dialog, setContextMenuOpen])

  // La barra de título alinea las pestañas con el borde de este panel.
  const shownWidth = collapsed ? COLLAPSED_WIDTH : width
  useEffect(() => {
    document.documentElement.style.setProperty('--sidebar-w', `${shownWidth}px`)
  }, [shownWidth])

  // El redimensionado usa un overlay a pantalla completa (en vez de escuchar
  // mousemove/mouseup en window) porque el <webview> corre en su propio proceso: en
  // cuanto el cursor pasa por encima suyo, esos eventos dejan de llegar a la ventana
  // principal y el arrastre se queda "pegado". El overlay, al estar por delante en el
  // apilamiento, intercepta el ratón todo el tiempo mientras se arrastra.
  function onResizeMove(e: React.MouseEvent): void {
    const next = Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, e.clientX - RAIL_WIDTH))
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

  // Al moverse a otro grupo con el teclado la fila se vuelve a crear: el foco tiene que
  // seguir en ella cuando llegue el estado nuevo.
  const refocus = useRef<string | null>(null)
  const refocusTimer = useRef(0)
  useEffect(() => {
    if (refocus.current) document.querySelector<HTMLElement>(`[data-service="${refocus.current}"]`)?.focus()
  }, [profile?.services])

  if (!profile) return <div className="sidebar" />

  const blocks = sidebarBlocks(profile.services)
  const services = displayOrder(profile.services)
  const groups = groupNames(profile.services)

  const setGroup = (instanceId: string, group: string): Promise<unknown> => window.socialite.updateService(profile.id, instanceId, { group })

  // Guarda el orden nuevo y, si hace falta, el grupo en el que queda la red.
  async function arrange(instanceId: string, group: string, ids: string[]): Promise<void> {
    if (!profile) return
    const current = services.find((s) => s.instanceId === instanceId)
    if (current && (current.group ?? '') !== group) await setGroup(instanceId, group)
    await window.socialite.reorderServices(profile.id, ids)
  }

  // Soltar una red sobre otra: ocupa su sitio y entra en su grupo (o sale del suyo).
  async function reorder(fromId: string, toId: string): Promise<void> {
    const ids = services.map((s) => s.instanceId)
    const from = ids.indexOf(fromId)
    const to = ids.indexOf(toId)
    if (from < 0 || to < 0 || from === to) return
    const group = services[to].group ?? ''
    ids.splice(to, 0, ids.splice(from, 1)[0])
    await arrange(fromId, group, ids)
  }

  // Entrar en un grupo es ponerse al final del grupo: así el grupo no cambia de sitio.
  async function joinGroup(instanceId: string, group: string): Promise<void> {
    const ids = services.map((s) => s.instanceId).filter((id) => id !== instanceId)
    const last = services.filter((s) => s.group === group && s.instanceId !== instanceId).pop()
    if (!last) return void (await setGroup(instanceId, group))
    ids.splice(ids.indexOf(last.instanceId) + 1, 0, instanceId)
    await arrange(instanceId, group, ids)
  }

  // Alternativa de teclado al arrastre: Alt+↑ / Alt+↓ sobre una red la mueve en la lista.
  async function moveBy(instanceId: string, delta: -1 | 1): Promise<void> {
    const b = blocks.findIndex((block) => block.members.some((m) => m.instanceId === instanceId))
    if (b < 0) return
    const { group, members } = blocks[b]
    const i = members.findIndex((m) => m.instanceId === instanceId)
    const next = blocks.map((block) => block.members.map((m) => m.instanceId))
    let nextGroup = group ?? ''
    if (group !== null) {
      // Dentro del grupo se intercambia; en el borde, solo se sale del grupo.
      if (members[i + delta]) [next[b][i], next[b][i + delta]] = [next[b][i + delta], next[b][i]]
      else nextGroup = ''
    } else {
      const neighbor = blocks[b + delta]
      if (!neighbor) return
      // Un grupo abierto se recorre por dentro; uno plegado se salta entero.
      if (neighbor.group !== null && !closedGroups.includes(groupKey(neighbor.group))) nextGroup = neighbor.group
      else [next[b], next[b + delta]] = [next[b + delta], next[b]]
    }
    window.clearTimeout(refocusTimer.current)
    refocus.current = instanceId
    await arrange(instanceId, nextGroup, next.flat())
    window.clearTimeout(refocusTimer.current)
    refocusTimer.current = window.setTimeout(() => (refocus.current = null), 500)
  }

  const groupKey = (group: string): string => `${profile.id}/${group}`

  function toggleGroup(group: string): void {
    const key = groupKey(group)
    const next = closedGroups.includes(key) ? closedGroups.filter((k) => k !== key) : [...closedGroups, key]
    setClosedGroups(next)
    localStorage.setItem(COLLAPSED_KEY, JSON.stringify(next))
  }

  // Renombrar o deshacer un grupo es cambiarlo en todas sus redes (una a una: cada
  // cambio relee lo guardado).
  async function regroup(group: string, next: string): Promise<void> {
    if (next === group) return
    // Un grupo plegado sigue plegado con su nombre nuevo.
    if (closedGroups.includes(groupKey(group))) {
      const keys = closedGroups.filter((k) => k !== groupKey(group) && k !== groupKey(next))
      if (next) keys.push(groupKey(next))
      setClosedGroups(keys)
      localStorage.setItem(COLLAPSED_KEY, JSON.stringify(keys))
    }
    for (const s of services.filter((x) => x.group === group)) await setGroup(s.instanceId, next)
  }

  function groupMenuItems(group: string): ContextMenuItem[] {
    return [
      { label: t('sb.groupRename'), icon: Pencil, onClick: () => setDialog({ kind: 'rename', group }) },
      { label: t('sb.groupUngroup'), icon: FolderMinus, onClick: () => void regroup(group, '') }
    ]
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
        label: instance.notificationsEnabled ? t('sb.mute') : t('sb.unmute'),
        icon: instance.notificationsEnabled ? BellOff : Bell,
        onClick: () => window.socialite.updateService(profile.id, instance.instanceId, { notificationsEnabled: !instance.notificationsEnabled })
      },
      {
        label: t('sb.darkAuto'),
        icon: Moon,
        checked: dark === 'auto',
        separatorBefore: true,
        onClick: () => setDark(dark === 'auto' ? 'off' : 'auto')
      },
      {
        label: t('sb.darkForce'),
        icon: MoonStar,
        checked: dark === 'force',
        onClick: () => setDark(dark === 'force' ? 'off' : 'force')
      },
      // "Siempre activa" y "dormir aunque avise" se excluyen.
      {
        label: instance.keepAlive ? t('sb.keepOff') : t('sb.keepOn'),
        icon: instance.keepAlive ? PowerOff : Pin,
        checked: !!instance.keepAlive,
        separatorBefore: true,
        onClick: () => window.socialite.updateService(profile.id, instance.instanceId, { keepAlive: !instance.keepAlive, sleepWhenIdle: false })
      },
      // Las silenciadas o sin avisos ya se duermen solas.
      ...(instance.notificationsEnabled && entry?.notifSupport !== 'none'
        ? [
            {
              label: t('sb.sleepIdle'),
              icon: MoonStar,
              checked: !!instance.sleepWhenIdle,
              disabled: !useStore.getState().state.settings.hibernateAfterMinutes,
              onClick: () => window.socialite.updateService(profile.id, instance.instanceId, { sleepWhenIdle: !instance.sleepWhenIdle, keepAlive: false })
            }
          ]
        : []),
      { label: t('sb.css'), icon: Paintbrush, checked: !!instance.customCss, onClick: () => setDialog({ kind: 'css', instance }) },
      ...groups.map((group, i) => ({
        label: t('sb.groupMove', { name: group }),
        icon: Folder,
        checked: instance.group === group,
        separatorBefore: i === 0,
        onClick: () => void joinGroup(instance.instanceId, group)
      })),
      { label: t('sb.groupNew'), icon: FolderPlus, separatorBefore: groups.length === 0, onClick: () => setDialog({ kind: 'group', instance }) },
      ...(instance.group ? [{ label: t('sb.groupRemove'), icon: FolderMinus, onClick: () => void setGroup(instance.instanceId, '') }] : []),
      {
        label: t('sb.duplicate'),
        icon: Copy,
        separatorBefore: true,
        onClick: () => entry && openNewBrowserTab(entry.url)
      },
      {
        label: t('sb.openSystem'),
        icon: ExternalLink,
        onClick: () => entry && window.socialite.openExternal(entry.url)
      },
      {
        label: t('sb.unload'),
        icon: Power,
        separatorBefore: true,
        disabled: !useStore.getState().everOpened.has(instance.instanceId),
        onClick: () => closeService(instance.instanceId)
      },
      {
        label: t('sb.clearCache'),
        icon: Eraser,
        onClick: () => window.socialite.clearCache({ profileId: profile.id, instanceId: instance.instanceId })
      },
      {
        label: t('sb.logout'),
        icon: LogOut,
        onClick: async () => {
          if (!entry) return
          const ok = await confirmAction({
            title: t('sb.logoutTitle', { name: entry.name }),
            message: t('sb.logoutMsg'),
            confirmLabel: t('sb.logoutConfirm'),
            danger: true
          })
          if (ok) window.socialite.clearServiceData(profile.id, instance.instanceId, entry.url)
        }
      },
      {
        label: t('sb.remove'),
        icon: Trash2,
        danger: true,
        onClick: async () => {
          const name = instance.customName || entry?.name || ''
          const ok = await confirmAction({
            title: t('sb.removeTitle', { name }),
            message: t('sb.removeMsg'),
            confirmLabel: t('sb.removeConfirm'),
            danger: true
          })
          if (!ok) return
          if (useStore.getState().activeInstanceId === instance.instanceId) setActiveInstance(null)
          await window.socialite.removeService(profile.id, instance.instanceId)
        }
      }
    ]
  }

  function toggleCollapsed(): void {
    window.socialite.updateSettings({ sidebarCollapsed: !collapsed })
  }

  return (
    <div className={`sidebar${collapsed ? ' collapsed' : ''}${isResizing ? ' resizing' : ''}`} style={{ width: shownWidth }}>
      <div className="sidebar-header">
        <div className="sidebar-profile-name">{profileLabel(profile, t)}</div>
        <button
          className="toolbar-icon-btn sidebar-collapse-btn"
          title={collapsed ? t('sb.expand') : t('sb.collapse')}
          aria-label={collapsed ? t('sb.expand') : t('sb.collapse')}
          aria-pressed={collapsed}
          onClick={toggleCollapsed}
        >
          {collapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
        </button>
      </div>

      <button className="sidebar-search" title={t('sb.search')} aria-label={t('sb.search')} onClick={() => openCommandPalette(true)}>
        <Search size={14} style={{ flexShrink: 0 }} />
        <span className="sb-label">{t('sb.search')}</span>
        <kbd className="sb-label">Ctrl K</kbd>
      </button>

      <div className="service-list">
        {blocks.map((block) => {
          const closed = block.group !== null && closedGroups.includes(groupKey(block.group))
          // Plegado, se sigue viendo la red en la que estás.
          const shown = closed ? block.members.filter((m) => !isBrowserView && m.instanceId === activeInstanceId) : block.members
          const pending = block.members.reduce((sum, m) => sum + (unread[m.instanceId] ?? 0), 0)
          const group = block.group
          return (
            // El bloque de un grupo va sangrado y separado: se ve dónde acaba.
            <div key={group === null ? block.members[0].instanceId : `group:${group}`} className={group === null ? 'service-block' : 'service-block grouped'}>
              {group !== null && (
                <button
                  className={`service-group${closed ? ' closed' : ''}`}
                  aria-expanded={!closed}
                  title={collapsed ? group : undefined}
                  aria-label={t('sb.groupAria', { name: group })}
                  onClick={() => toggleGroup(group)}
                  onContextMenu={(e) => {
                    e.preventDefault()
                    setGroupMenu({ x: e.clientX, y: e.clientY, group })
                  }}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => dragId && void joinGroup(dragId, group)}
                >
                  <ChevronDown size={12} />
                  <span className="service-group-name sb-label">{group}</span>
                  {closed && pending > 0 && <span className="service-badge sb-label">{pending > 99 ? '99+' : pending}</span>}
                </button>
              )}
              {shown.map((instance) => {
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
                    onDrop={() => dragId && void reorder(dragId, instance.instanceId)}
                    onMove={(delta) => void moveBy(instance.instanceId, delta)}
                  />
                )
              })}
            </div>
          )
        })}
      </div>

      <div className="sidebar-footer">
        <button className="btn-add-service" title={t('sb.add')} aria-label={t('sb.add')} onClick={() => openAddService(true)}>
          <Plus size={15} style={{ flexShrink: 0 }} />
          <span className="sb-label">{t('sb.add')}</span>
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
      {groupMenu && <ContextMenu x={groupMenu.x} y={groupMenu.y} items={groupMenuItems(groupMenu.group)} onClose={() => setGroupMenu(null)} />}
      {dialog?.kind === 'css' && (
        <TextDialog
          title={t('sb.cssTitle', { name: dialog.instance.customName || getCatalogEntry(dialog.instance.catalogId)?.name || '' })}
          label={t('sb.cssHint')}
          initial={dialog.instance.customCss ?? ''}
          multiline
          allowEmpty
          maxLength={MAX_CUSTOM_CSS}
          onSave={(customCss) => void window.socialite.updateService(profile.id, dialog.instance.instanceId, { customCss })}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'group' && (
        <TextDialog title={t('sb.groupNew')} label={t('sb.groupName')} maxLength={MAX_GROUP_NAME} onSave={(name) => void joinGroup(dialog.instance.instanceId, name)} onClose={() => setDialog(null)} />
      )}
      {dialog?.kind === 'rename' && (
        <TextDialog title={t('sb.groupRename')} label={t('sb.groupName')} initial={dialog.group} maxLength={MAX_GROUP_NAME} onSave={(name) => void regroup(dialog.group, name)} onClose={() => setDialog(null)} />
      )}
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
  onMove: (delta: -1 | 1) => void
}): JSX.Element {
  // Cada fila escucha solo SU contador: un mensaje nuevo en una red ya no vuelve a
  // renderizar toda la barra lateral.
  const t = useT()
  const count = useStore((s) => s.unread[instance.instanceId] ?? 0)
  // Sin cargar: se ve apagada, y se enciende al abrirla.
  const asleep = useStore((s) => !s.everOpened.has(instance.instanceId))
  const name = instance.customName || entry.name
  const spoken = asleep ? t('sb.asleep', { name }) : name
  return (
    <button
      draggable
      data-service={instance.instanceId}
      onDragStart={onDragStart}
      onDragOver={(e) => e.preventDefault()}
      onDrop={onDrop}
      className={`service-item${selected ? ' active' : ''}${asleep ? ' asleep' : ''}`}
      title={asleep ? spoken : collapsed ? name : undefined}
      aria-label={count > 0 ? t('sb.unreadAria', { name, count }) : spoken}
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
      <span className="service-icon-wrap">
        <ServiceIcon service={entry} />
        {collapsed && count > 0 && <span className="service-badge-dot">{count > 9 ? '9+' : count}</span>}
      </span>
      <span className="service-name sb-label">{name}</span>
      {!instance.notificationsEnabled && <BellOff size={13} className="sb-label" style={{ color: 'var(--text-tertiary)', flexShrink: 0 }} />}
      {count > 0 && <span className="service-badge sb-label" aria-hidden="true">{count > 99 ? '99+' : count}</span>}
    </button>
  )
}
