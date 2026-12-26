import { app, net, nativeImage } from 'electron'
import { join } from 'path'
import { existsSync, mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from 'fs'
import store from './store'
import { getCatalogEntry } from '../shared/catalog'
import type { CatalogService } from '../shared/types'
import { isLocalHost } from './urls'

// Iconos de las redes, guardados en disco: se descargan al añadir una red (y para las
// que ya estaban sin icono), se usan sin internet y se borran cuando esa red ya no está
// en ningún perfil. Un archivo por red: <userData>/service-icons/<id-del-catálogo>.png

const MIN_SIZE = 32
const MAX_SIZE = 128

function iconsDir(): string {
  const dir = join(app.getPath('userData'), 'service-icons')
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
  return dir
}

// Los ids vienen del catálogo ("whatsapp") o los genera la app ("custom-ab12cd34"),
// nunca de una página, pero igual se restringen a un nombre de archivo seguro.
function iconFile(id: string): string | null {
  return /^[\w-]{1,64}$/.test(id) ? join(iconsDir(), `${id}.png`) : null
}

async function fetchBuffer(url: string): Promise<Buffer | undefined> {
  try {
    // Con el user-agent de un Chrome normal: algunas webs (LinkedIn…) rechazan peticiones
    // con el de Electron.
    const res = await net.fetch(url, {
      signal: AbortSignal.timeout(8000),
      headers: { 'User-Agent': app.userAgentFallback, Accept: 'text/html,image/*,*/*;q=0.8' }
    })
    if (!res.ok) return undefined
    return Buffer.from(await res.arrayBuffer())
  } catch {
    return undefined // sin conexión o sitio caído
  }
}

function toPng(buf: Buffer): Buffer | undefined {
  try {
    const img = nativeImage.createFromBuffer(buf)
    // Google devuelve un globo genérico diminuto cuando no tiene el icono real.
    if (img.isEmpty() || img.getSize().width < MIN_SIZE) return undefined
    return (img.getSize().width > MAX_SIZE ? img.resize({ width: MAX_SIZE }) : img).toPNG()
  } catch {
    return undefined
  }
}

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47])

// Electron en Linux no decodifica .ico. Se abre el contenedor a mano y se saca la imagen
// más grande: si viene como PNG se usa tal cual; si viene como bitmap de 32 bits (lo más
// habitual en .ico antiguos) se convierte a PNG.
function pngFromIco(buf: Buffer): Buffer {
  if (buf.length < 22 || buf.readUInt16LE(0) !== 0 || buf.readUInt16LE(2) !== 1) return Buffer.alloc(0)
  const count = buf.readUInt16LE(4)
  let best: Buffer | null = null
  let bestWidth = 0
  for (let i = 0; i < count; i++) {
    const entry = 6 + i * 16
    if (entry + 16 > buf.length) break
    const width = buf[entry] || 256 // 0 significa 256
    const size = buf.readUInt32LE(entry + 8)
    const offset = buf.readUInt32LE(entry + 12)
    const data = buf.subarray(offset, offset + size)
    if (width <= bestWidth) continue

    if (data.length >= 4 && data.subarray(0, 4).equals(PNG_SIGNATURE)) {
      best = data
      bestWidth = width
      continue
    }
    // Bitmap (DIB): cabecera de 40 bytes, alto doblado (incluye la máscara), 32 bpp,
    // filas de abajo arriba en BGRA.
    if (data.length > 40 && data.readUInt32LE(0) === 40 && data.readUInt16LE(14) === 32) {
      const w = data.readInt32LE(4)
      const h = Math.abs(data.readInt32LE(8)) / 2
      if (w !== width || h !== width || data.length < 40 + w * h * 4) continue
      const px = Buffer.alloc(w * h * 4)
      for (let y = 0; y < h; y++) {
        data.copy(px, y * w * 4, 40 + (h - 1 - y) * w * 4, 40 + (h - y) * w * 4)
      }
      try {
        best = nativeImage.createFromBitmap(px, { width: w, height: h }).toPNG()
        bestWidth = width
      } catch {
        /* imagen corrupta: se prueba la siguiente */
      }
    }
  }
  return best ?? Buffer.alloc(0)
}

// Iconos declarados en el HTML de la página (<link rel="icon" / apple-touch-icon>),
// de mayor a menor tamaño declarado.
async function iconLinksFromPage(siteUrl: string): Promise<string[]> {
  const html = await fetchBuffer(siteUrl)
  if (!html) return []
  const text = html.subarray(0, 200_000).toString('utf-8')
  const found: Array<{ href: string; size: number }> = []
  for (const tag of text.match(/<link\b[^>]*>/gi) ?? []) {
    if (!/rel=["'][^"']*icon[^"']*["']/i.test(tag)) continue
    const href = /href=["']([^"']+)["']/i.exec(tag)?.[1]
    if (!href) continue
    const size = Number(/sizes=["'](\d+)x\d+["']/i.exec(tag)?.[1] ?? 0)
    try {
      found.push({ href: new URL(href, siteUrl).toString(), size })
    } catch {
      /* href inválido */
    }
  }
  return found.sort((a, b) => b.size - a.size).map((f) => f.href)
}

async function downloadIcon(entry: CatalogService): Promise<Buffer | undefined> {
  const sources: Array<() => Promise<string[]>> = [
    // A Google no se le pregunta por direcciones de tu red: no tiene su icono.
    async () => (isLocalHost(entry.domain) ? [] : [`https://www.google.com/s2/favicons?domain=${encodeURIComponent(entry.domain)}&sz=128`]),
    async () => iconLinksFromPage(entry.url),
    async () => [new URL('/favicon.ico', entry.url).toString(), new URL('/apple-touch-icon.png', entry.url).toString()]
  ]
  for (const source of sources) {
    for (const url of await source()) {
      const raw = await fetchBuffer(url)
      const png = raw && (toPng(raw) ?? toPng(pngFromIco(raw)))
      if (png) return png
    }
  }
  return undefined
}

let onChange: () => void = () => undefined
export function onServiceIconsChanged(cb: () => void): void {
  onChange = cb
}

// Descarga (si hace falta) el icono de una red concreta. true si ya hay icono.
export async function ensureServiceIcon(entry: CatalogService): Promise<boolean> {
  const file = iconFile(entry.id)
  if (!file) return false
  if (existsSync(file)) return true
  const png = await downloadIcon(entry)
  if (!png) return false
  writeFileSync(file, png)
  onChange()
  return true
}

// Ids que tienen que tener icono guardado: las redes añadidas a algún perfil, más los
// sitios personalizados (que viven en la lista aunque no estén añadidos a un perfil).
function neededIds(): Set<string> {
  const ids = new Set<string>()
  for (const p of store.get('profiles')) for (const s of p.services) ids.add(s.catalogId)
  for (const c of store.get('customServices')) ids.add(c.id)
  return ids
}

let running = false
let again = false

// Deja la carpeta de iconos al día: descarga los que faltan y borra los de redes que ya
// no están en ningún sitio.
export async function syncServiceIcons(): Promise<void> {
  if (running) {
    again = true
    return
  }
  running = true
  let changed = false
  try {
    do {
      again = false
      const needed = neededIds()

      for (const name of readdirSync(iconsDir())) {
        if (!name.endsWith('.png')) continue
        if (!needed.has(name.slice(0, -4))) {
          try {
            unlinkSync(join(iconsDir(), name))
            changed = true
          } catch {
            /* ya no existía */
          }
        }
      }

      const missing = [...needed].filter((id) => {
        const f = iconFile(id)
        return f && !existsSync(f)
      })
      // De cuatro en cuatro, para no abrir 30 conexiones a la vez.
      for (let i = 0; i < missing.length; i += 4) {
        const batch = missing.slice(i, i + 4)
        const results = await Promise.all(
          batch.map(async (id) => {
            const entry = getCatalogEntry(id)
            if (!entry) return false
            const file = iconFile(id)
            const png = file ? await downloadIcon(entry) : undefined
            if (!png || !file) return false
            writeFileSync(file, png)
            return true
          })
        )
        if (results.some(Boolean)) changed = true
      }
    } while (again)
  } finally {
    running = false
  }
  if (changed) onChange()
}

// Todos los iconos guardados, como data URL, para que la interfaz los pinte sin pedirlos
// a internet.
export function getAllServiceIcons(): Record<string, string> {
  const out: Record<string, string> = {}
  for (const name of readdirSync(iconsDir())) {
    if (!name.endsWith('.png')) continue
    try {
      out[name.slice(0, -4)] = `data:image/png;base64,${readFileSync(join(iconsDir(), name)).toString('base64')}`
    } catch {
      /* archivo a medio escribir */
    }
  }
  return out
}

// Sitios personalizados creados con la versión anterior guardaban el icono dentro de la
// configuración: se pasan a archivo y se quitan de allí (el estado queda más ligero).
export function migrateInlineCustomIcons(): void {
  const list = store.get('customServices')
  if (!list.some((c) => (c as CatalogService & { iconDataUrl?: string }).iconDataUrl)) return
  const next = list.map((c) => {
    const { iconDataUrl, ...rest } = c as CatalogService & { iconDataUrl?: string }
    const file = iconFile(c.id)
    if (iconDataUrl && file && !existsSync(file)) {
      try {
        writeFileSync(file, Buffer.from(iconDataUrl.split(',')[1] ?? '', 'base64'))
      } catch {
        /* se descargará de nuevo */
      }
    }
    return rest
  })
  store.set('customServices', next)
}
