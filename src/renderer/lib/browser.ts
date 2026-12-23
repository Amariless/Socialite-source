import { stripHash, isRecordableUrl, type Bookmark } from '../../shared/browser'
import { useStore, type BrowserTab } from '../state/store'
import { tr } from './i18n'
import type { BrowserNavHandle } from '../components/BrowserWebview'

// Los mandos de navegación de cada pestaña cargada (atrás, recargar, ir a…).
export const tabNav = new Map<string, BrowserNavHandle>()

export function findBookmark(bookmarks: Bookmark[], tab: Pick<BrowserTab, 'profileId' | 'url'> | null | undefined): Bookmark | undefined {
  if (!tab || !isRecordableUrl(tab.url)) return undefined
  return bookmarks.find((b) => b.profileId === tab.profileId && stripHash(b.url) === stripHash(tab.url))
}

// Marca o desmarca la página de la pestaña (Ctrl+D y la estrella de la barra).
export function toggleBookmark(tab: BrowserTab | null | undefined): void {
  if (!tab || !isRecordableUrl(tab.url)) return
  const existing = findBookmark(useStore.getState().bookmarks, tab)
  const { toast } = useStore.getState()
  if (existing) void window.socialite.removeBookmark(existing.id).then(() => toast(tr('toast.bookmarkRemoved'), 'info'))
  else void window.socialite.addBookmark(tab.profileId, tab.url, tab.title, tab.favicon).then(() => toast(tr('toast.bookmarkAdded'), 'success'))
}

// Perfil al que pertenece lo que se está viendo en el navegador (marcadores, historial).
export function browserProfileId(): string {
  const s = useStore.getState()
  const tab = s.browserTabs.find((t) => t.id === s.activeBrowserTabId)
  return tab?.profileId || s.state.settings.activeProfileId || s.state.profiles[0]?.id || ''
}

export function faviconLetter(text: string): string {
  return (text.trim()[0] ?? '?').toUpperCase()
}
