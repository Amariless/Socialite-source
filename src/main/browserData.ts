import { app } from 'electron'
import { existsSync, readFileSync, writeFileSync, renameSync } from 'fs'
import { writeFile, rename } from 'fs/promises'
import { join } from 'path'
import { nanoid } from 'nanoid'
import {
  buildBookmarksHtml,
  hostOf,
  itemHost,
  isRecordableUrl,
  parseBookmarksHtml,
  rankLocal,
  stripHash,
  ZOOM_STEPS,
  type Bookmark,
  type HistoryEntry,
  type SessionTab,
  type Suggestion
} from '../shared/browser'
import { logError } from './log'

// Marcadores, historial y pestañas guardadas del navegador. Todo en un solo JSON propio
// (no en la configuración principal: el historial crece y esa se difunde a la interfaz
// entera en cada cambio). Se guarda con retraso y de forma atómica.

interface Data {
  bookmarks: Bookmark[]
  history: HistoryEntry[]
  session: SessionTab[]
  // Accesos fijados en la pestaña nueva (el orden de la lista es el que se ve).
  shortcuts: Bookmark[]
  // Icono de cada sitio visitado (dominio → dirección del icono), para dibujar los accesos.
  favicons: Record<string, string>
  // Zoom elegido por sitio (navegador) o por red; ver zoom.ts.
  zoom: Record<string, number>
}

const MAX_HISTORY = 5000
const MAX_BOOKMARKS = 5000
const MAX_SESSION_TABS = 60
const MAX_SHORTCUTS = 60
const MAX_FAVICONS = 600
const MAX_ZOOM = 1000

let data: Data | null = null
let historyIndex = new Map<string, HistoryEntry>()
const lastCounted = new Map<string, number>()
let saveTimer: NodeJS.Timeout | null = null
let changeListener: (() => void) | null = null
let shortcutsListener: (() => void) | null = null

const filePath = (): string => join(app.getPath('userData'), 'browser-data.json')
const key = (profileId: string, url: string): string => `${profileId}\n${stripHash(url)}`

function str(v: unknown, max: number): string {
  return typeof v === 'string' ? v.slice(0, max) : ''
}

function load(): Data {
  if (data) return data
  const empty: Data = { bookmarks: [], history: [], session: [], shortcuts: [], favicons: {}, zoom: {} }
  try {
    if (existsSync(filePath())) {
      const raw = JSON.parse(readFileSync(filePath(), 'utf8')) as Partial<Data>
      const bookmarks = (Array.isArray(raw.bookmarks) ? raw.bookmarks : [])
        .filter((b) => b && typeof b.url === 'string' && isRecordableUrl(b.url) && typeof b.profileId === 'string')
        .map((b) => ({
          id: str(b.id, 40) || nanoid(10),
          profileId: b.profileId,
          url: b.url,
          title: str(b.title, 300),
          favicon: typeof b.favicon === 'string' && isRecordableUrl(b.favicon) ? b.favicon : undefined,
          createdAt: Number(b.createdAt) || Date.now()
        }))
      const history = (Array.isArray(raw.history) ? raw.history : [])
        .filter((h) => h && typeof h.url === 'string' && isRecordableUrl(h.url) && typeof h.profileId === 'string')
        .map((h) => ({
          id: str(h.id, 40) || nanoid(10),
          profileId: h.profileId,
          url: h.url,
          title: str(h.title, 300),
          lastVisit: Number(h.lastVisit) || 0,
          visits: Math.max(1, Number(h.visits) || 1)
        }))
      const session = (Array.isArray(raw.session) ? raw.session : [])
        .filter((t) => t && typeof t.url === 'string' && isRecordableUrl(t.url) && typeof t.profileId === 'string')
        .slice(0, MAX_SESSION_TABS)
        .map((t) => ({ profileId: t.profileId, url: t.url, title: str(t.title, 300), pinned: t.pinned === true }))
      const shortcuts = (Array.isArray(raw.shortcuts) ? raw.shortcuts : [])
        .filter((b) => b && typeof b.url === 'string' && isRecordableUrl(b.url) && typeof b.profileId === 'string')
        .slice(0, MAX_SHORTCUTS)
        .map((b) => ({
          id: str(b.id, 40) || nanoid(10),
          profileId: b.profileId,
          url: b.url,
          title: str(b.title, 300),
          favicon: typeof b.favicon === 'string' && isRecordableUrl(b.favicon) ? b.favicon : undefined,
          createdAt: Number(b.createdAt) || Date.now()
        }))
      const favicons: Record<string, string> = {}
      if (raw.favicons && typeof raw.favicons === 'object') {
        for (const [host, icon] of Object.entries(raw.favicons).slice(0, MAX_FAVICONS)) {
          if (typeof icon === 'string' && isRecordableUrl(icon)) favicons[host] = icon
        }
      }
      const zoom: Record<string, number> = {}
      if (raw.zoom && typeof raw.zoom === 'object') {
        for (const [name, factor] of Object.entries(raw.zoom).slice(0, MAX_ZOOM)) {
          if (typeof factor === 'number' && ZOOM_STEPS.includes(factor)) zoom[name] = factor
        }
      }
      data = { bookmarks, history, session, shortcuts, favicons, zoom }
    } else data = empty
  } catch (err) {
    logError('browser-data', err instanceof Error ? err.message : String(err))
    // Dañado: se aparta antes de que el próximo guardado lo pise con uno vacío.
    if (err instanceof SyntaxError || err instanceof TypeError) {
      try {
        renameSync(filePath(), filePath().replace(/\.json$/, `.damaged-${Date.now()}.json`))
      } catch (e) {
        logError('browser-data', e instanceof Error ? e.message : String(e))
      }
    }
    data = empty
  }
  historyIndex = new Map(data.history.map((h) => [key(h.profileId, h.url), h]))
  return data
}

// Cambios hechos y cambios ya en disco: al salir se escribe también lo que estaba a medio guardar.
let version = 0
let savedVersion = 0

function scheduleSave(delay = 1500): void {
  version++
  if (saveTimer) return
  saveTimer = setTimeout(() => {
    saveTimer = null
    const writing = version
    const tmp = `${filePath()}.tmp`
    writeFile(tmp, JSON.stringify(load()), 'utf8')
      .then(async () => {
        if (savedVersion >= writing) return // ya se escribió algo igual o más nuevo
        await rename(tmp, filePath())
        savedVersion = Math.max(savedVersion, writing)
      })
      .catch((err) => logError('browser-data', err instanceof Error ? err.message : String(err)))
  }, delay)
}

// Al salir se escribe lo pendiente de forma síncrona.
export function flushBrowserData(): void {
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = null
  if (!data || savedVersion === version) return
  try {
    const tmp = `${filePath()}.flush.tmp`
    writeFileSync(tmp, JSON.stringify(data), 'utf8')
    renameSync(tmp, filePath())
    savedVersion = version
  } catch (err) {
    logError('browser-data', err instanceof Error ? err.message : String(err))
  }
}

export function onBookmarksChanged(cb: () => void): void {
  changeListener = cb
}

export function onShortcutsChanged(cb: () => void): void {
  shortcutsListener = cb
}

// --- Zoom ---

export function getSavedZoom(name: string): number | undefined {
  return load().zoom[name]
}

export function setSavedZoom(name: string, factor: number | null): void {
  const d = load()
  if (factor === null) delete d.zoom[name]
  else if (name in d.zoom || Object.keys(d.zoom).length < MAX_ZOOM) d.zoom[name] = factor
  scheduleSave()
}

// --- Accesos de la pestaña nueva ---

export function listShortcuts(): Bookmark[] {
  return load().shortcuts
}

export function addShortcut(profileId: string, url: string, title: string, favicon?: string): Bookmark | null {
  const d = load()
  if (!isRecordableUrl(url) || d.shortcuts.length >= MAX_SHORTCUTS) return null
  const existing = d.shortcuts.find((b) => b.profileId === profileId && stripHash(b.url) === stripHash(url))
  if (existing) return existing
  const shortcut: Bookmark = {
    id: nanoid(10),
    profileId,
    url: url.slice(0, 2000),
    title: title.trim().slice(0, 100) || hostOf(url),
    favicon: favicon && isRecordableUrl(favicon) ? favicon.slice(0, 2000) : undefined,
    createdAt: Date.now()
  }
  d.shortcuts.push(shortcut)
  scheduleSave(300)
  shortcutsListener?.()
  return shortcut
}

export function updateShortcut(id: string, patch: { title?: unknown; url?: unknown }): void {
  const b = load().shortcuts.find((x) => x.id === id)
  if (!b) return
  if (typeof patch.title === 'string' && patch.title.trim()) b.title = patch.title.trim().slice(0, 100)
  if (typeof patch.url === 'string' && isRecordableUrl(patch.url)) b.url = patch.url.slice(0, 2000)
  scheduleSave(300)
  shortcutsListener?.()
}

export function removeShortcut(id: string): void {
  const d = load()
  const before = d.shortcuts.length
  d.shortcuts = d.shortcuts.filter((b) => b.id !== id)
  if (d.shortcuts.length === before) return
  scheduleSave(300)
  shortcutsListener?.()
}

// Pone el acceso `id` en el lugar de `targetId` (arrastrar para reordenar).
export function moveShortcut(id: string, targetId: string): void {
  const d = load()
  const from = d.shortcuts.findIndex((b) => b.id === id)
  const to = d.shortcuts.findIndex((b) => b.id === targetId)
  if (from < 0 || to < 0 || from === to) return
  const [moved] = d.shortcuts.splice(from, 1)
  d.shortcuts.splice(to, 0, moved)
  scheduleSave(300)
  shortcutsListener?.()
}

export function recordFavicon(pageUrl: string, icon: string): void {
  if (!isRecordableUrl(pageUrl) || !isRecordableUrl(icon) || icon.length > 2000) return
  const d = load()
  const host = hostOf(pageUrl)
  if (d.favicons[host] === icon) return
  d.favicons[host] = icon
  const hosts = Object.keys(d.favicons)
  if (hosts.length > MAX_FAVICONS) delete d.favicons[hosts[0]]
  scheduleSave()
}

export function listFavicons(): Record<string, string> {
  return load().favicons
}

// --- Marcadores ---

export function listBookmarks(): Bookmark[] {
  return load().bookmarks
}

export function addBookmark(profileId: string, url: string, title: string, favicon?: string): Bookmark | null {
  const d = load()
  if (!isRecordableUrl(url) || d.bookmarks.length >= MAX_BOOKMARKS) return null
  const existing = d.bookmarks.find((b) => b.profileId === profileId && stripHash(b.url) === stripHash(url))
  if (existing) return existing
  const bookmark: Bookmark = {
    id: nanoid(10),
    profileId,
    url: url.slice(0, 2000),
    title: title.trim().slice(0, 300) || url,
    favicon: favicon && isRecordableUrl(favicon) ? favicon.slice(0, 2000) : undefined,
    createdAt: Date.now()
  }
  d.bookmarks.push(bookmark)
  scheduleSave(300)
  changeListener?.()
  return bookmark
}

export function updateBookmark(id: string, patch: { title?: unknown; url?: unknown }): void {
  const b = load().bookmarks.find((x) => x.id === id)
  if (!b) return
  if (typeof patch.title === 'string' && patch.title.trim()) b.title = patch.title.trim().slice(0, 300)
  if (typeof patch.url === 'string' && isRecordableUrl(patch.url)) b.url = patch.url.slice(0, 2000)
  scheduleSave(300)
  changeListener?.()
}

export function removeBookmark(id: string): void {
  const d = load()
  const before = d.bookmarks.length
  d.bookmarks = d.bookmarks.filter((b) => b.id !== id)
  if (d.bookmarks.length === before) return
  scheduleSave(300)
  changeListener?.()
}

export function importBookmarks(profileId: string, html: string): number {
  let added = 0
  for (const item of parseBookmarksHtml(html)) {
    const before = load().bookmarks.length
    const b = addBookmark(profileId, item.url, item.title)
    if (b && load().bookmarks.length > before) {
      if (item.addedAt) b.createdAt = item.addedAt
      added++
    }
  }
  return added
}

export function exportBookmarks(profileId: string): string {
  return buildBookmarksHtml(load().bookmarks.filter((b) => b.profileId === profileId))
}

// --- Historial ---

export function recordVisit(profileId: string, url: string, title: string): void {
  if (!isRecordableUrl(url)) return
  const d = load()
  const k = key(profileId, url)
  const now = Date.now()
  const existing = historyIndex.get(k)
  if (existing) {
    // Una página que navega varias veces seguidas por dentro (SPA) cuenta una vez.
    if (now - (lastCounted.get(k) ?? 0) > 5000) existing.visits++
    existing.lastVisit = now
    if (title) existing.title = title.slice(0, 300)
  } else {
    const entry: HistoryEntry = { id: nanoid(10), profileId, url: stripHash(url).slice(0, 2000), title: title.slice(0, 300), lastVisit: now, visits: 1 }
    d.history.push(entry)
    historyIndex.set(k, entry)
    if (d.history.length > MAX_HISTORY + 200) {
      d.history.sort((a, b) => b.lastVisit - a.lastVisit)
      for (const old of d.history.splice(MAX_HISTORY)) historyIndex.delete(key(old.profileId, old.url))
    }
  }
  lastCounted.set(k, now)
  if (lastCounted.size > 2000) lastCounted.clear()
  scheduleSave()
}

export function updateVisitTitle(profileId: string, url: string, title: string): void {
  const entry = historyIndex.get(key(profileId, url))
  if (!entry || !title || entry.title === title) return
  entry.title = title.slice(0, 300)
  scheduleSave()
}

export function listHistory(profileId: string, query: string, limit: number, host?: string): HistoryEntry[] {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean)
  return load()
    .history.filter((h) => h.profileId === profileId && (!host || itemHost(h) === host) && terms.every((t) => h.url.toLowerCase().includes(t) || h.title.toLowerCase().includes(t)))
    .sort((a, b) => b.lastVisit - a.lastVisit)
    .slice(0, limit)
}

// Devuelve lo borrado, para poder deshacerlo.
export function deleteHistory(ids: string[]): HistoryEntry[] {
  const set = new Set(ids)
  const d = load()
  const gone = d.history.filter((h) => set.has(h.id))
  for (const h of gone) historyIndex.delete(key(h.profileId, h.url))
  d.history = d.history.filter((h) => !set.has(h.id))
  scheduleSave()
  return gone
}

// Todo lo de un sitio en un perfil.
export function deleteHistoryHost(profileId: string, host: string): HistoryEntry[] {
  const ids = load()
    .history.filter((h) => h.profileId === profileId && itemHost(h) === host)
    .map((h) => h.id)
  return deleteHistory(ids)
}

// Vuelve a poner entradas borradas (deshacer). Solo del perfil dado y con forma válida.
export function restoreHistory(profileId: string, entries: HistoryEntry[]): void {
  const d = load()
  for (const e of entries) {
    if (e.profileId !== profileId || typeof e.url !== 'string' || !isRecordableUrl(e.url) || historyIndex.has(key(profileId, e.url))) continue
    const entry: HistoryEntry = {
      id: typeof e.id === 'string' ? e.id.slice(0, 40) : nanoid(10),
      profileId,
      url: e.url.slice(0, 2000),
      title: String(e.title ?? '').slice(0, 300),
      lastVisit: Number(e.lastVisit) || Date.now(),
      visits: Math.max(1, Number(e.visits) || 1)
    }
    d.history.push(entry)
    historyIndex.set(key(profileId, entry.url), entry)
  }
  scheduleSave()
}

// profileId null = todos los perfiles. `since` = ms desde el que borrar (0 = todo).
export function clearHistory(profileId: string | null, since: number): number {
  const d = load()
  const before = d.history.length
  d.history = d.history.filter((h) => !((profileId === null || h.profileId === profileId) && h.lastVisit >= since))
  historyIndex = new Map(d.history.map((h) => [key(h.profileId, h.url), h]))
  scheduleSave()
  return before - d.history.length
}

export function topSites(profileId: string, n: number): HistoryEntry[] {
  const now = Date.now()
  const seen = new Set<string>()
  return (
    load()
      .history.filter((h) => h.profileId === profileId)
      .map((h) => ({ h, score: Math.log2(h.visits + 1) * 10 + Math.max(0, 30 - (now - h.lastVisit) / 86_400_000) }))
      .sort((a, b) => b.score - a.score)
      .map((x) => x.h)
      // Un acceso por sitio: la página suya que más se usa.
      .filter((h) => {
        const host = itemHost(h)
        if (seen.has(host)) return false
        seen.add(host)
        return true
      })
      .slice(0, n)
  )
}

export function suggestLocal(profileId: string, query: string): Suggestion[] {
  const d = load()
  return rankLocal(
    query,
    d.bookmarks.filter((b) => b.profileId === profileId),
    d.history.filter((h) => h.profileId === profileId),
    5
  )
}

// --- Pestañas guardadas ---

export function getSession(): SessionTab[] {
  return load().session
}

export function saveSession(tabs: unknown): void {
  if (!Array.isArray(tabs)) return
  load().session = tabs
    .filter((t): t is SessionTab => !!t && typeof t.url === 'string' && isRecordableUrl(t.url) && typeof t.profileId === 'string')
    .slice(0, MAX_SESSION_TABS)
    .map((t) => ({
      profileId: t.profileId,
      url: t.url.slice(0, 2000),
      title: str(t.title, 300),
      pinned: t.pinned === true,
      ...(typeof t.favicon === 'string' && /^(https?:|data:image\/)/.test(t.favicon) && t.favicon.length < 4000 ? { favicon: t.favicon } : {})
    }))
  scheduleSave()
}

// Al borrar un perfil se va con todo lo suyo.
export function deleteProfileData(profileId: string): void {
  const d = load()
  d.bookmarks = d.bookmarks.filter((b) => b.profileId !== profileId)
  d.history = d.history.filter((h) => h.profileId !== profileId)
  d.session = d.session.filter((t) => t.profileId !== profileId)
  d.shortcuts = d.shortcuts.filter((b) => b.profileId !== profileId)
  d.zoom = Object.fromEntries(Object.entries(d.zoom).filter(([name]) => !name.startsWith(`b:${profileId}:`)))
  historyIndex = new Map(d.history.map((h) => [key(h.profileId, h.url), h]))
  scheduleSave(300)
  changeListener?.()
  shortcutsListener?.()
}
