import { net } from 'electron'
import { fillTemplate, parseSuggestions, suggestTemplate, type SearchEngineId } from '../shared/browser'

// Sugerencias de búsqueda del buscador elegido. Se piden desde aquí (no desde la
// interfaz) porque esos servicios no admiten peticiones desde una página, y sin cookies
// ni cabeceras que identifiquen la sesión.
const cache = new Map<string, { at: number; list: string[] }>()
const CACHE_MS = 5 * 60_000

export async function remoteSuggestions(engine: SearchEngineId, query: string): Promise<string[]> {
  const template = suggestTemplate(engine)
  const text = query.trim()
  if (!template || !text || text.length > 200) return []
  const cacheKey = `${engine}\n${text.toLowerCase()}`
  const hit = cache.get(cacheKey)
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.list
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 2500)
  try {
    const res = await net.fetch(fillTemplate(template, text), { signal: controller.signal, credentials: 'omit' })
    if (!res.ok) return []
    const list = parseSuggestions(JSON.parse(await res.text()))
    cache.set(cacheKey, { at: Date.now(), list })
    if (cache.size > 200) cache.delete(cache.keys().next().value as string)
    return list
  } catch {
    return []
  } finally {
    clearTimeout(timer)
  }
}
