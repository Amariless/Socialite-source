// Lógica pura del navegador integrado (buscadores, direcciones, sugerencias, marcadores).
// Vive en shared para poder probarla sin Electron y usarla tanto desde el proceso
// principal como desde la interfaz.

export interface Bookmark {
  id: string
  profileId: string
  url: string
  title: string
  favicon?: string
  createdAt: number
}

export interface HistoryEntry {
  id: string
  profileId: string
  url: string
  title: string
  lastVisit: number
  visits: number
}

export type DownloadState = 'progressing' | 'completed' | 'cancelled' | 'interrupted'

export interface DownloadItem {
  id: string
  name: string
  url: string
  path: string
  received: number
  total: number
  state: DownloadState
  startedAt: number
}

export interface Suggestion {
  kind: 'bookmark' | 'history' | 'search'
  // Dirección para los dos primeros tipos; el texto buscado para "search".
  text: string
  title?: string
}

// Pestaña guardada para "continuar donde lo dejé".
// Dirección con la que nace el <webview> de una pestaña dormida al despertar (ver tabSleep.ts).
export const WAKE_SRC = 'about:blank#socialite-wake='

export interface SessionTab {
  profileId: string
  url: string
  title: string
  pinned?: boolean
  favicon?: string
}

export type SearchEngineId = 'google' | 'duckduckgo' | 'bing' | 'brave' | 'yahoo' | 'ecosia' | 'startpage' | 'custom'

export interface SearchEngine {
  id: Exclude<SearchEngineId, 'custom'>
  name: string
  // %s se sustituye por la búsqueda.
  url: string
  suggest?: string
}

export const SEARCH_ENGINES: SearchEngine[] = [
  { id: 'google', name: 'Google', url: 'https://www.google.com/search?q=%s', suggest: 'https://suggestqueries.google.com/complete/search?client=firefox&q=%s' },
  { id: 'duckduckgo', name: 'DuckDuckGo', url: 'https://duckduckgo.com/?q=%s', suggest: 'https://duckduckgo.com/ac/?type=list&q=%s' },
  { id: 'bing', name: 'Bing', url: 'https://www.bing.com/search?q=%s', suggest: 'https://api.bing.com/osjson.aspx?query=%s' },
  { id: 'brave', name: 'Brave Search', url: 'https://search.brave.com/search?q=%s', suggest: 'https://search.brave.com/api/suggest?q=%s' },
  { id: 'yahoo', name: 'Yahoo', url: 'https://search.yahoo.com/search?p=%s', suggest: 'https://search.yahoo.com/sugg/gossip/gossip-us-ff/?command=%s&output=fxjson' },
  { id: 'ecosia', name: 'Ecosia', url: 'https://www.ecosia.org/search?q=%s' },
  { id: 'startpage', name: 'Startpage', url: 'https://www.startpage.com/do/search?q=%s' }
]

export interface SearchPrefs {
  searchEngine: SearchEngineId
  customSearchUrl: string
}

// Una plantilla propia solo vale si es http(s) y lleva %s.
export function isValidSearchTemplate(template: unknown): template is string {
  if (typeof template !== 'string' || template.length > 500 || !template.includes('%s')) return false
  try {
    const u = new URL(template.replace('%s', 'x'))
    return u.protocol === 'http:' || u.protocol === 'https:'
  } catch {
    return false
  }
}

export function searchTemplate(prefs: SearchPrefs): string {
  if (prefs.searchEngine === 'custom' && isValidSearchTemplate(prefs.customSearchUrl)) return prefs.customSearchUrl
  return (SEARCH_ENGINES.find((e) => e.id === prefs.searchEngine) ?? SEARCH_ENGINES[0]).url
}

export function searchEngineName(prefs: SearchPrefs): string {
  if (prefs.searchEngine === 'custom' && isValidSearchTemplate(prefs.customSearchUrl)) {
    try {
      return new URL(prefs.customSearchUrl.replace('%s', 'x')).hostname.replace(/^www\./, '')
    } catch {
      /* cae al nombre por defecto */
    }
  }
  return (SEARCH_ENGINES.find((e) => e.id === prefs.searchEngine) ?? SEARCH_ENGINES[0]).name
}

export function suggestTemplate(engine: SearchEngineId): string | null {
  return SEARCH_ENGINES.find((e) => e.id === engine)?.suggest ?? null
}

export function fillTemplate(template: string, query: string): string {
  return template.replace('%s', encodeURIComponent(query))
}

const HOST_LABEL = '[\\p{L}\\p{N}_-]+'
const DOMAIN_RE = new RegExp(`^${HOST_LABEL}(\\.${HOST_LABEL})+(:\\d+)?([/?#].*)?$`, 'u')
const LOCAL_RE = /^(localhost|\d{1,3}(\.\d{1,3}){3}|\[[0-9a-f:]+\])(:\d+)?([/?#].*)?$/i

// ¿Lo escrito parece una dirección (y no una búsqueda)?
export function looksLikeUrl(input: string): boolean {
  const text = input.trim()
  if (!text || /\s/.test(text)) return false
  return /^https?:\/\//i.test(text) || LOCAL_RE.test(text) || DOMAIN_RE.test(text)
}

// Lo que se escribe en la barra de dirección → la URL a cargar. null = no hay nada que
// cargar. Solo se cargan http(s) y about:blank; `javascript:`, `file:` y similares se
// tratan como texto de búsqueda.
export function resolveInput(input: string, prefs: SearchPrefs): string | null {
  const text = input.trim()
  if (!text) return null
  if (text === 'about:blank') return text
  if (/^https?:\/\//i.test(text)) {
    try {
      return new URL(text).toString()
    } catch {
      return fillTemplate(searchTemplate(prefs), text)
    }
  }
  if (!/\s/.test(text)) {
    if (LOCAL_RE.test(text)) return `http://${text}`
    if (DOMAIN_RE.test(text)) return `https://${text}`
  }
  return fillTemplate(searchTemplate(prefs), text)
}

// La búsqueda de un texto en el buscador elegido, aunque parezca una dirección.
export function searchUrl(text: string, prefs: SearchPrefs): string {
  return fillTemplate(searchTemplate(prefs), text.trim())
}

// Dirección de un acceso o marcador escrita a mano: "ejemplo.com" vale. null = no es una dirección.
export function normalizeSiteUrl(input: string): string | null {
  if (!looksLikeUrl(input)) return null
  return resolveInput(input, { searchEngine: 'google', customSearchUrl: '' })
}

// --- Pestaña nueva: fondo ---

// Colores sueltos (nada de degradados) para el fondo de la pestaña nueva.
export const NEWTAB_COLORS = ['#f3eee4', '#e4ebef', '#e8e3ee', '#e3ebe4', '#15181d', '#1b2433', '#1d2a24', '#2a1f24']

export function isHexColor(value: unknown): value is string {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)
}

// ¿Oscuro? Decide si el texto de encima va en claro o en oscuro.
// Color de texto (blanco o casi negro) que más contraste da sobre un fondo hexadecimal,
// para las iniciales de una red cuando no hay icono.
export function readableOn(hex: string): string {
  const n = parseInt(hex.slice(1), 16)
  const lin = (v: number): number => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  const lum = 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255)
  // Contraste con blanco (1,05 / (lum + 0,05)) frente al de #111 (luminancia 0,006).
  return 1.05 / (lum + 0.05) >= (lum + 0.05) / 0.056 ? '#ffffff' : '#111111'
}

export function isDarkColor(hex: string): boolean {
  const n = parseInt(hex.slice(1), 16)
  const lum = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255
  return lum < 0.55
}

const IMAGE_EXTS = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'avif']
export const NEWTAB_IMAGE_EXTS = IMAGE_EXTS
export const NEWTAB_IMAGE_MAX_BYTES = 10 * 1024 * 1024

// Escalones de zoom, los mismos que en un navegador (1 = 100 %).
export const ZOOM_STEPS = [0.25, 0.33, 0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5]

export function stepZoom(factor: number, direction: 'in' | 'out'): number {
  const steps = direction === 'in' ? ZOOM_STEPS : [...ZOOM_STEPS].reverse()
  const next = steps.find((s) => (direction === 'in' ? s > factor + 0.001 : s < factor - 0.001))
  return next ?? steps[steps.length - 1]
}

// Color de relleno estable para el icono de una página sin favicon (mismo sitio, mismo color).
export function hostColor(host: string): string {
  let h = 0
  for (const c of host) h = (h * 31 + c.charCodeAt(0)) % 360
  return `hsl(${h} 32% 42%)`
}

// Lo que se enseña de una dirección en listas y botones: sin protocolo ni "www.".
export function displayUrl(url: string): string {
  try {
    const u = new URL(url)
    const rest = u.pathname === '/' && !u.search ? '' : `${u.pathname}${u.search}`
    return `${u.host.replace(/^www\./, '')}${rest}`
  } catch {
    return url
  }
}

export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

// El dominio de un marcador o una visita guardados, recordado: las sugerencias y los sitios
// frecuentes lo piden para miles de ellos en cada letra y en cada pestaña nueva. Se apoya en
// la propia entrada, así que se olvida con ella y no guarda nada de lo privado.
const itemHosts = new WeakMap<object, { url: string; host: string }>()
export function itemHost(item: { url: string }): string {
  let saved = itemHosts.get(item)
  if (saved?.url !== item.url) itemHosts.set(item, (saved = { url: item.url, host: hostOf(item.url) }))
  return saved.host
}

// La misma página sin la parte "#…": para no contarla dos veces en el historial.
export function stripHash(url: string): string {
  const i = url.indexOf('#')
  return i < 0 ? url : url.slice(0, i)
}

export function isRecordableUrl(url: string): boolean {
  return /^https?:\/\//i.test(url)
}

// Respuesta de los servicios de sugerencias (formato OpenSearch): ["texto", ["a", "b", …]].
export function parseSuggestions(body: unknown, limit = 6): string[] {
  if (!Array.isArray(body) || !Array.isArray(body[1])) return []
  const query = typeof body[0] === 'string' ? body[0].toLowerCase() : ''
  const out: string[] = []
  for (const item of body[1]) {
    const text = typeof item === 'string' ? item : item && typeof item === 'object' && typeof (item as { phrase?: unknown }).phrase === 'string' ? (item as { phrase: string }).phrase : ''
    const clean = text.trim()
    if (clean && clean.length <= 200 && clean.toLowerCase() !== query && !out.includes(clean)) out.push(clean)
    if (out.length >= limit) break
  }
  return out
}

interface Rankable {
  url: string
  title: string
}

// Sugerencias locales: marcadores y páginas visitadas que contengan todas las palabras
// escritas. Mejor puntuación a las que empiezan por lo escrito, a los marcadores y a las
// más visitadas o recientes.
export function rankLocal(
  query: string,
  bookmarks: Rankable[],
  history: (Rankable & { visits: number; lastVisit: number })[],
  limit = 5,
  now = Date.now()
): Suggestion[] {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (terms.length === 0) return []
  const scored = new Map<string, { s: Suggestion; score: number }>()

  const consider = (item: Rankable, kind: 'bookmark' | 'history', base: number): void => {
    const url = item.url.toLowerCase()
    const title = item.title.toLowerCase()
    if (!terms.every((t) => url.includes(t) || title.includes(t))) return
    const host = itemHost(item).toLowerCase()
    let score = base
    if (host.startsWith(terms[0])) score += 40
    else if (url.includes(terms[0])) score += 10
    if (title.startsWith(terms[0])) score += 15
    const key = stripHash(item.url)
    const prev = scored.get(key)
    if (prev && prev.score >= score) return
    scored.set(key, { s: { kind, text: item.url, title: item.title || undefined }, score })
  }

  for (const b of bookmarks) consider(b, 'bookmark', 50)
  for (const h of history) {
    const ageDays = Math.max(0, (now - h.lastVisit) / 86_400_000)
    consider(h, 'history', Math.min(30, Math.log2(h.visits + 1) * 6) + Math.max(0, 15 - ageDays))
  }
  return [...scored.values()]
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => x.s)
}

// --- Marcadores en HTML (el formato "Netscape" que usan todos los navegadores) ---

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'" }

function decodeEntities(text: string): string {
  return text.replace(/&(#x?[0-9a-f]+|\w+);/gi, (whole, name: string) => {
    const lower = name.toLowerCase()
    if (lower in ENTITIES) return ENTITIES[lower]
    if (lower.startsWith('#x')) return String.fromCodePoint(parseInt(lower.slice(2), 16) || 0x3f)
    if (lower.startsWith('#')) return String.fromCodePoint(parseInt(lower.slice(1), 10) || 0x3f)
    return whole
  })
}

function encodeEntities(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

export function parseBookmarksHtml(html: string, max = 5000): { url: string; title: string; addedAt?: number }[] {
  const out: { url: string; title: string; addedAt?: number }[] = []
  const re = /<a\s+([^>]*?)>([\s\S]*?)<\/a>/gi
  let m: RegExpExecArray | null
  while ((m = re.exec(html)) && out.length < max) {
    const href = /href\s*=\s*"([^"]*)"/i.exec(m[1]) ?? /href\s*=\s*'([^']*)'/i.exec(m[1])
    if (!href) continue
    const url = decodeEntities(href[1]).trim()
    if (!isRecordableUrl(url)) continue
    const title = decodeEntities(m[2].replace(/<[^>]*>/g, '')).trim()
    const added = /add_date\s*=\s*"(\d+)"/i.exec(m[1])
    out.push({ url, title: title || hostOf(url), addedAt: added ? Number(added[1]) * 1000 : undefined })
  }
  return out
}

export function buildBookmarksHtml(bookmarks: { url: string; title: string; createdAt: number }[]): string {
  const lines = bookmarks.map((b) => `    <DT><A HREF="${encodeEntities(b.url)}" ADD_DATE="${Math.floor(b.createdAt / 1000)}">${encodeEntities(b.title || b.url)}</A>`)
  return [
    '<!DOCTYPE NETSCAPE-Bookmark-file-1>',
    '<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">',
    '<TITLE>Bookmarks</TITLE>',
    '<H1>Bookmarks</H1>',
    '<DL><p>',
    ...lines,
    '</DL><p>',
    ''
  ].join('\n')
}

// Extensiones que el sistema ejecutaría al abrirlas: de una descarga solo se enseña la
// carpeta, no se abre desde la aplicación.
const RUNNABLE = /\.(exe|msi|bat|cmd|com|scr|ps1|vbs|vbe|js|jse|wsf|jar|lnk|reg|sh|bash|run|desktop|appimage|deb|rpm|pkg|app|command|apk)$/i

export function isRunnableFile(name: string): boolean {
  return RUNNABLE.test(name)
}

// Por qué no cargó una página, a partir del código de error de red de Chromium, para
// explicarlo con palabras en vez de enseñar el código.
export type LoadErrorKind = 'offline' | 'dns' | 'refused' | 'timeout' | 'certificate' | 'generic' | 'crashed'

export function loadErrorKind(code: number): LoadErrorKind {
  if (code === -106) return 'offline'
  if (code === -105 || code === -137) return 'dns'
  if (code === -100 || code === -101 || code === -102 || code === -104 || code === -109 || code === -324) return 'refused'
  if (code === -7 || code === -118) return 'timeout'
  if (code <= -200 && code >= -299) return 'certificate'
  return 'generic'
}

// Cuánto esperar para volver a cargar una red que no cargó por culpa de la conexión (sin red,
// servidor caído, al volver de suspensión). null: no es de la conexión y no se reintenta solo.
export function retryDelayMs(code: number, attempt: number): number | null {
  const kind = loadErrorKind(code)
  // -21: la red cambió a mitad de la carga.
  if (kind !== 'offline' && kind !== 'dns' && kind !== 'refused' && kind !== 'timeout' && code !== -21) return null
  return [5000, 15_000, 30_000][attempt] ?? 60_000
}

// Texto comparable sin mayúsculas ni tildes ("Música" se encuentra escribiendo "musica").
export function foldText(text: string): string {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
}

