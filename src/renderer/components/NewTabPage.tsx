import { useEffect, useMemo, useState } from 'react'
import { EyeOff, Search, Plus, Pin, Palette, Pencil, Trash2, ExternalLink, Image as ImageIcon, Check } from 'lucide-react'
import { useStore } from '../state/store'
import { NEWTAB_COLORS, hostColor, hostOf, isDarkColor, isHexColor, searchEngineName, stripHash, type Bookmark, type HistoryEntry } from '../../shared/browser'
import ContextMenu from './ContextMenu'
import SiteDialog from './SiteDialog'
import Switch from './Switch'
import { useLang, useT } from '../lib/i18n'

// Lo que se ve en una pestaña en blanco: buscador, reloj, los accesos que el usuario fija
// y las páginas que más visita, sobre el fondo que haya elegido. Se dibuja encima del
// <webview> vacío; al abrir una dirección desaparece.
export default function NewTabPage({
  profileId,
  isPrivate,
  visible,
  onOpen
}: {
  profileId: string
  isPrivate: boolean
  visible: boolean
  onOpen: (url: string) => void
}): JSX.Element {
  const t = useT()
  const lang = useLang()
  const settings = useStore((s) => s.state.settings)
  const allShortcuts = useStore((s) => s.shortcuts)
  const image = useStore((s) => s.newTabImage)
  const loadImage = useStore((s) => s.loadNewTabImage)
  const focusAddressBar = useStore((s) => s.focusAddressBar)
  const [top, setTop] = useState<HistoryEntry[]>([])
  const [favicons, setFavicons] = useState<Record<string, string>>({})
  const [now, setNow] = useState(() => new Date())
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<Bookmark | null>(null)
  const [menu, setMenu] = useState<{ x: number; y: number; shortcut: Bookmark } | null>(null)
  const [customizing, setCustomizing] = useState(false)
  const [dragId, setDragId] = useState<string | null>(null)
  const [dropId, setDropId] = useState<string | null>(null)

  const bg = settings.newTabBg
  useEffect(() => {
    if (visible && bg === 'image') loadImage()
  }, [visible, bg, loadImage])

  useEffect(() => {
    if (!visible || isPrivate) return
    let cancelled = false
    window.socialite.getFavicons().then((f) => !cancelled && setFavicons(f))
    if (settings.newTabFrequent) window.socialite.getTopSites(profileId).then((sites) => !cancelled && setTop(sites))
    return () => {
      cancelled = true
    }
  }, [profileId, visible, isPrivate, settings.newTabFrequent])

  useEffect(() => {
    if (!visible || !settings.newTabClock) return
    const timer = setInterval(() => setNow(new Date()), 15_000)
    return () => clearInterval(timer)
  }, [visible, settings.newTabClock])

  const shortcuts = useMemo(() => allShortcuts.filter((s) => s.profileId === profileId), [allShortcuts, profileId])
  const pinned = new Set(shortcuts.map((s) => stripHash(s.url)))
  const frequent = top.filter((h) => !pinned.has(stripHash(h.url))).slice(0, 8)

  const hasImage = bg === 'image' && !!image
  const color = isHexColor(bg) ? bg : null
  const tone = hasImage ? 'dark' : color ? (isDarkColor(color) ? 'dark' : 'light') : undefined
  const engine = searchEngineName(settings)

  if (isPrivate) {
    return (
      <div className="newtab">
        <div className="newtab-content newtab-private">
          <EyeOff size={30} />
          <h2>{t('newtab.private')}</h2>
          <p>{t('newtab.private.desc')}</p>
        </div>
      </div>
    )
  }

  function pickImage(): void {
    window.socialite.pickNewTabBackground().then((data) => {
      if (data) useStore.getState().setNewTabImage(data)
    })
  }

  async function removeImage(): Promise<void> {
    await window.socialite.removeNewTabBackground()
    useStore.getState().setNewTabImage(null)
  }

  return (
    <div className="newtab" data-tone={tone} style={color ? { background: color } : undefined}>
      {hasImage && (
        <>
          <div className="newtab-image" style={{ backgroundImage: `url("${image}")` }} />
          <div className="newtab-dim" />
        </>
      )}

      <div className="newtab-scroll">
      <div className="newtab-content">
        {settings.newTabClock && (
          <div className="newtab-clock">
            <time>{now.toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit' })}</time>
            <span>{now.toLocaleDateString(lang, { weekday: 'long', day: 'numeric', month: 'long' })}</span>
          </div>
        )}

        <button className="newtab-search" onClick={focusAddressBar}>
          <Search size={16} />
          <span>{t('tab.address', { engine })}</span>
        </button>

        <div className="newtab-grid">
          {shortcuts.map((s) => (
            <div
              key={s.id}
              className={`newtab-tile${dragId === s.id ? ' dragging' : ''}${dropId === s.id ? ' drop-target' : ''}`}
              draggable
              onDragStart={(e) => {
                setDragId(s.id)
                e.dataTransfer.effectAllowed = 'move'
                e.dataTransfer.setData('text/plain', s.id)
              }}
              onDragOver={(e) => {
                if (!dragId || dragId === s.id) return
                e.preventDefault()
                if (dropId !== s.id) setDropId(s.id)
              }}
              onDrop={(e) => {
                e.preventDefault()
                if (dragId) void window.socialite.moveShortcut(dragId, s.id)
                setDragId(null)
                setDropId(null)
              }}
              onDragEnd={() => {
                setDragId(null)
                setDropId(null)
              }}
              onContextMenu={(e) => {
                e.preventDefault()
                setMenu({ x: e.clientX, y: e.clientY, shortcut: s })
              }}
            >
              <button className="newtab-tile-main" title={s.url} onClick={() => onOpen(s.url)}>
                <SiteIcon url={s.url} favicon={s.favicon ?? favicons[hostOf(s.url)]} />
                <span className="newtab-tile-label">{s.title}</span>
              </button>
            </div>
          ))}
          <button className="newtab-tile newtab-tile-add" onClick={() => setAdding(true)} aria-label={t('newtab.add')}>
            <span className="newtab-tile-icon">
              <Plus size={20} />
            </span>
            <span className="newtab-tile-label">{t('newtab.add')}</span>
          </button>
        </div>

        {settings.newTabFrequent && frequent.length > 0 && (
          <section className="newtab-frequent">
            <h3>{t('newtab.frequent')}</h3>
            <div className="newtab-grid">
              {frequent.map((h) => (
                <div key={h.id} className="newtab-tile">
                  <button className="newtab-tile-main" title={h.url} onClick={() => onOpen(h.url)}>
                    <SiteIcon url={h.url} favicon={favicons[hostOf(h.url)]} />
                    <span className="newtab-tile-label">{h.title || hostOf(h.url)}</span>
                  </button>
                  <button
                    className="newtab-tile-pin"
                    title={t('newtab.pinTo')}
                    aria-label={t('newtab.pinTo')}
                    onClick={() => void window.socialite.addShortcut(profileId, h.url, h.title, favicons[hostOf(h.url)])}
                  >
                    <Pin size={12} />
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
      </div>

      <button className="newtab-customize" onClick={() => setCustomizing((v) => !v)} aria-expanded={customizing}>
        <Palette size={14} /> {t('newtab.customize')}
      </button>

      {customizing && (
        <>
          <div className="context-menu-backdrop" onMouseDown={() => setCustomizing(false)} />
          <div className="newtab-panel" role="dialog" aria-label={t('newtab.customize')}>
            <h4>{t('newtab.background')}</h4>
            <div className="newtab-swatches">
              <button className={`newtab-swatch default${bg === 'default' ? ' on' : ''}`} title={t('newtab.bg.default')} aria-label={t('newtab.bg.default')} onClick={() => void window.socialite.updateSettings({ newTabBg: 'default' })}>
                {bg === 'default' && <Check size={14} />}
              </button>
              {NEWTAB_COLORS.map((c) => (
                <button key={c} className={`newtab-swatch${bg.toLowerCase() === c ? ' on' : ''}`} style={{ background: c }} aria-label={c} onClick={() => void window.socialite.updateSettings({ newTabBg: c })}>
                  {bg.toLowerCase() === c && <Check size={14} color={isDarkColor(c) ? '#fff' : '#111'} />}
                </button>
              ))}
              <button
                className={`newtab-swatch image${bg === 'image' ? ' on' : ''}`}
                style={image ? { backgroundImage: `url("${image}")` } : undefined}
                title={t('newtab.bg.image')}
                aria-label={t('newtab.bg.image')}
                onClick={() => (image ? void window.socialite.updateSettings({ newTabBg: 'image' }) : pickImage())}
              >
                {!image && <ImageIcon size={15} />}
                {bg === 'image' && image && <Check size={14} color="#fff" />}
              </button>
            </div>
            <div className="newtab-panel-actions">
              <button className="btn btn-secondary" onClick={pickImage}>
                {image ? t('newtab.bg.change') : t('newtab.bg.choose')}
              </button>
              {image && (
                <button className="btn btn-secondary" onClick={() => void removeImage()}>
                  {t('newtab.bg.remove')}
                </button>
              )}
            </div>
            <div className="newtab-panel-row">
              <span>{t('newtab.clock')}</span>
              <Switch label={t('newtab.clock')} on={settings.newTabClock} onChange={(v) => void window.socialite.updateSettings({ newTabClock: v })} />
            </div>
            <div className="newtab-panel-row">
              <span>{t('newtab.frequent')}</span>
              <Switch label={t('newtab.frequent')} on={settings.newTabFrequent} onChange={(v) => void window.socialite.updateSettings({ newTabFrequent: v })} />
            </div>
          </div>
        </>
      )}

      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          onClose={() => setMenu(null)}
          items={[
            { label: t('bm.openNew'), icon: ExternalLink, onClick: () => useStore.getState().openNewBrowserTab(menu.shortcut.url) },
            { label: t('bm.edit'), icon: Pencil, onClick: () => setEditing(menu.shortcut) },
            { label: t('newtab.removeShortcut'), icon: Trash2, danger: true, separatorBefore: true, onClick: () => void window.socialite.removeShortcut(menu.shortcut.id) }
          ]}
        />
      )}
      {adding && <SiteDialog title={t('newtab.add')} onSave={(title, url) => void window.socialite.addShortcut(profileId, url, title)} onClose={() => setAdding(false)} />}
      {editing && (
        <SiteDialog
          title={t('bm.edit')}
          initialName={editing.title}
          initialUrl={editing.url}
          onSave={(title, url) => void window.socialite.updateShortcut(editing.id, { title, url })}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  )
}

// Icono de un acceso: el favicon del sitio si se conoce y carga; si no, su inicial sobre un
// color propio de ese sitio.
function SiteIcon({ url, favicon }: { url: string; favicon?: string }): JSX.Element {
  const [failed, setFailed] = useState<string>()
  const host = hostOf(url)
  return (
    <span className="newtab-tile-icon">
      {favicon && failed !== favicon ? (
        <img src={favicon} alt="" onError={() => setFailed(favicon)} />
      ) : (
        <span className="newtab-tile-letter" style={{ background: hostColor(host) }}>
          {(host[0] ?? '?').toUpperCase()}
        </span>
      )}
    </span>
  )
}
