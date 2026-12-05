import { useState } from 'react'
import { BookMarked, ExternalLink, Pencil, Trash2 } from 'lucide-react'
import { useStore } from '../state/store'
import type { Bookmark } from '../../shared/browser'
import type { BrowserNavHandle } from './BrowserWebview'
import ContextMenu from './ContextMenu'
import { BookmarkEditDialog } from './BookmarksModal'
import Favicon from './Favicon'
import { useT } from '../lib/i18n'

// Fila de marcadores bajo la barra de dirección (los del perfil de la pestaña actual).
export default function BookmarksBar({ activeNav }: { activeNav: BrowserNavHandle | null }): JSX.Element | null {
  const t = useT()
  const show = useStore((s) => s.state.settings.showBookmarksBar)
  const profileId = useStore((s) => s.browserTabs.find((x) => x.id === s.activeBrowserTabId)?.profileId ?? s.state.settings.activeProfileId)
  const all = useStore((s) => s.bookmarks)
  const openNewBrowserTab = useStore((s) => s.openNewBrowserTab)
  const setPanel = useStore((s) => s.setPanel)
  const [menu, setMenu] = useState<{ x: number; y: number; bookmark: Bookmark } | null>(null)
  const [editing, setEditing] = useState<Bookmark | null>(null)

  const list = all.filter((b) => b.profileId === profileId)
  if (!show || list.length === 0) return null

  return (
    <div className="bookmarks-bar" role="toolbar" aria-label={t('bm.title')}>
      <div className="bookmarks-bar-items">
        {list.map((b) => (
          <button
            key={b.id}
            className="bookmark-chip"
            title={`${b.title}\n${b.url}`}
            onClick={(e) => (e.ctrlKey || e.metaKey ? openNewBrowserTab(b.url) : activeNav?.goTo(b.url))}
            onAuxClick={(e) => e.button === 1 && openNewBrowserTab(b.url)}
            onContextMenu={(e) => {
              e.preventDefault()
              setMenu({ x: e.clientX, y: e.clientY, bookmark: b })
            }}
          >
            <Favicon src={b.favicon} />
            <span>{b.title}</span>
          </button>
        ))}
      </div>
      <button className="bookmark-chip bookmarks-all" title={t('bm.title')} aria-label={t('bm.title')} onClick={() => setPanel('bookmarks')}>
        <BookMarked size={14} />
      </button>
      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          onClose={() => setMenu(null)}
          items={[
            { label: t('bm.openNew'), icon: ExternalLink, onClick: () => openNewBrowserTab(menu.bookmark.url) },
            { label: t('bm.edit'), icon: Pencil, onClick: () => setEditing(menu.bookmark) },
            { label: t('bm.delete'), icon: Trash2, danger: true, separatorBefore: true, onClick: () => void window.socialite.removeBookmark(menu.bookmark.id) }
          ]}
        />
      )}
      {editing && <BookmarkEditDialog bookmark={editing} onClose={() => setEditing(null)} />}
    </div>
  )
}
