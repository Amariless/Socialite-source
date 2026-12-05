import { useState } from 'react'
import { X, Pencil, Trash2, Upload, Download } from 'lucide-react'
import { useStore } from '../state/store'
import { hostOf, type Bookmark } from '../../shared/browser'
import { browserProfileId } from '../lib/browser'
import Favicon from './Favicon'
import SiteDialog from './SiteDialog'
import { useT } from '../lib/i18n'
import { useEscapeClose } from '../hooks/useEscapeClose'
import { useFocusTrap } from '../hooks/useFocusTrap'

export function BookmarkEditDialog({ bookmark, onClose }: { bookmark: Bookmark; onClose: () => void }): JSX.Element {
  const t = useT()
  return (
    <SiteDialog
      title={t('bm.edit')}
      initialName={bookmark.title}
      initialUrl={bookmark.url}
      onSave={(title, url) => void window.socialite.updateBookmark(bookmark.id, { title, url })}
      onClose={onClose}
    />
  )
}

export default function BookmarksModal({ onClose }: { onClose: () => void }): JSX.Element {
  const t = useT()
  useEscapeClose(onClose)
  const trapRef = useFocusTrap<HTMLDivElement>()
  const all = useStore((s) => s.bookmarks)
  const openNewBrowserTab = useStore((s) => s.openNewBrowserTab)
  const [profileId] = useState(browserProfileId)
  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState<Bookmark | null>(null)
  const [note, setNote] = useState('')

  const q = query.trim().toLowerCase()
  const list = all.filter((b) => b.profileId === profileId && (!q || b.title.toLowerCase().includes(q) || b.url.toLowerCase().includes(q)))

  async function doImport(): Promise<void> {
    const n = await window.socialite.importBookmarks(profileId)
    setNote(n > 0 ? t('bm.imported', { n }) : '')
  }

  return (
    <div className="modal-overlay" onMouseDown={onClose}>
      <div ref={trapRef} className="modal-card list-modal" role="dialog" aria-modal="true" aria-labelledby="bm-heading" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2 id="bm-heading">{t('bm.title')}</h2>
          <div style={{ marginLeft: 'auto', display: 'flex', gap: 4 }}>
            <button className="toolbar-icon-btn" title={t('bm.import')} aria-label={t('bm.import')} onClick={() => void doImport()}>
              <Upload size={15} />
            </button>
            <button className="toolbar-icon-btn" title={t('bm.export')} aria-label={t('bm.export')} disabled={list.length === 0 && all.every((b) => b.profileId !== profileId)} onClick={() => void window.socialite.exportBookmarks(profileId)}>
              <Download size={15} />
            </button>
            <button className="toolbar-icon-btn" onClick={onClose} aria-label={t('common.close')}>
              <X size={16} />
            </button>
          </div>
        </div>
        <div className="list-modal-search">
          <input className="text-input" autoFocus aria-label={t('bm.search')} placeholder={t('bm.search')} value={query} onChange={(e) => setQuery(e.target.value)} />
          {note && <span className="list-modal-note">{note}</span>}
        </div>
        <div className="list-modal-body">
          {list.length === 0 && <div className="list-empty">{all.some((b) => b.profileId === profileId) ? t('hist.empty') : t('bm.empty')}</div>}
          {list.map((b) => (
            <div key={b.id} className="list-row">
              <button
                className="list-row-main"
                title={b.url}
                onClick={() => {
                  openNewBrowserTab(b.url)
                  onClose()
                }}
              >
                <Favicon src={b.favicon} size={16} className="list-row-icon" />
                <span className="list-row-title">{b.title}</span>
                <span className="list-row-sub">{hostOf(b.url)}</span>
              </button>
              <button className="toolbar-icon-btn" title={t('bm.edit')} aria-label={t('bm.edit')} onClick={() => setEditing(b)}>
                <Pencil size={14} />
              </button>
              <button className="toolbar-icon-btn" title={t('bm.delete')} aria-label={t('bm.delete')} onClick={() => void window.socialite.removeBookmark(b.id)}>
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </div>
      </div>
      {editing && <BookmarkEditDialog bookmark={editing} onClose={() => setEditing(null)} />}
    </div>
  )
}
