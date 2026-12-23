import { useMemo, useState } from 'react'
import type { CatalogService } from '../../shared/types'
import { useStore } from '../state/store'
import { BRAND_ICONS } from '../brandIcons.generated'
import { isHexColor, readableOn } from '../../shared/browser'

function initials(name: string): string {
  return name
    .split(' ')
    .map((w) => w[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase()
}

// Los SVG de simple-icons no traen `fill` ni `width`/`height` en la raíz: sin eso, el
// navegador los renderiza a su tamaño por defecto (no al del contenedor) y se ven con
// un recorte/desplazamiento raro. Se los añadimos: currentColor para poder pintarlos en
// blanco sobre la insignia de color, y 100%/100% para que rellenen el icono exacto.
function tint(svg: string): string {
  let out = svg
  if (!out.includes('fill="currentColor"')) out = out.replace('<svg ', '<svg fill="currentColor" ')
  if (!/\swidth=/.test(out)) out = out.replace('<svg ', '<svg width="100%" height="100%" ')
  return out
}

export default function ServiceIcon({
  service,
  size = 26,
  radius
}: {
  service: CatalogService
  size?: number
  radius?: number
}): JSX.Element {
  const [faviconFailed, setFaviconFailed] = useState(false)
  const savedIcon = useStore((s) => s.icons[service.id])
  const brandSvg = BRAND_ICONS[service.id]
  const tinted = useMemo(() => (brandSvg ? tint(brandSvg) : null), [brandSvg])
  const r = radius ?? 8
  const ink = isHexColor(service.color) ? readableOn(service.color) : undefined

  // 0) Icono ya descargado y guardado en disco: se ve igual sin internet.
  if (savedIcon) {
    return (
      <img
        className="service-icon"
        src={savedIcon}
        alt={service.name}
        width={size}
        height={size}
        style={{ borderRadius: r, background: 'transparent' }}
      />
    )
  }

  // 1) El favicon real del sitio — es el que de verdad reconoces (colores, degradados,
  //    forma exacta), así que lo intentamos primero mientras haya internet.
  if (!faviconFailed) {
    return (
      <img
        className="service-icon"
        src={`https://www.google.com/s2/favicons?domain=${service.domain}&sz=128`}
        alt={service.name}
        width={size}
        height={size}
        style={{ borderRadius: r, background: 'transparent' }}
        onError={() => setFaviconFailed(true)}
        onLoad={(e) => {
          // Cuando Google no tiene el favicon real de un dominio, en vez de fallar la
          // petición devuelve su icono de "globo" genérico de repuesto — una respuesta
          // válida (sin error) pero mucho más pequeña que el sz=128 pedido. Si detectamos
          // eso, lo tratamos igual que un fallo y caemos al logo de marca real que ya
          // tenemos empaquetado, en vez de quedarnos con el globo genérico.
          if (e.currentTarget.naturalWidth > 0 && e.currentTarget.naturalWidth < 64) setFaviconFailed(true)
        }}
      />
    )
  }

  // 2) Sin internet o el favicon no cargó: icono de marca embebido (offline, siempre
  //    disponible). No todas las marcas están (LinkedIn, Slack, Outlook, Skype — su
  //    paquete de iconos no las incluye por política de marcas registradas); para esas
  //    cae al paso 3.
  if (tinted) {
    return (
      <div
        className="service-icon"
        style={{ width: size, height: size, background: service.color, color: ink, borderRadius: r, padding: size * 0.22 }}
        dangerouslySetInnerHTML={{ __html: tinted }}
      />
    )
  }

  // 3) Último recurso: iniciales sobre el color de marca.
  return (
    <div
      className="service-icon"
      style={{ width: size, height: size, background: service.color, color: ink, borderRadius: r, fontSize: size * 0.4 }}
    >
      {initials(service.name)}
    </div>
  )
}
