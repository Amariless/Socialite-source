import { net, nativeImage } from 'electron'
import store from './store'

// Descarga el favicon de un sitio y lo devuelve como data URL, para guardarlo junto al
// sitio personalizado: así el icono sigue ahí sin internet (antes se pedía a Google
// cada vez que se abría la app y desaparecía si no había conexión).
export async function fetchIconDataUrl(domain: string, siteUrl: string): Promise<string | undefined> {
  const candidates = [
    `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=128`,
    new URL('/favicon.ico', siteUrl).toString()
  ]
  for (const src of candidates) {
    try {
      const res = await net.fetch(src, { signal: AbortSignal.timeout(8000) })
      if (!res.ok) continue
      const buf = Buffer.from(await res.arrayBuffer())
      const img = nativeImage.createFromBuffer(buf)
      // Google devuelve un globo genérico pequeño cuando no tiene el icono real.
      if (img.isEmpty() || img.getSize().width < 32) continue
      return `data:image/png;base64,${img.toPNG().toString('base64')}`
    } catch {
      /* sin conexión o sitio caído: probamos el siguiente */
    }
  }
  return undefined
}

// Sitios personalizados que se crearon sin conexión (o antes de existir esta función)
// y todavía no tienen su icono guardado: se reintenta al arrancar.
export async function cacheMissingCustomIcons(): Promise<void> {
  const list = store.get('customServices')
  let changed = false
  const next = await Promise.all(
    list.map(async (c) => {
      if (c.iconDataUrl) return c
      const iconDataUrl = await fetchIconDataUrl(c.domain, c.url)
      if (!iconDataUrl) return c
      changed = true
      return { ...c, iconDataUrl }
    })
  )
  if (changed) store.set('customServices', next)
}
