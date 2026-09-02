import { useMemo, useState } from 'react'
import type { CatalogService } from '../../shared/types'
import { BRAND_ICONS } from '../brandIcons.generated'

function initials(name: string): string {
  return name
    .split(' ')
    .map((w) => w[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase()
}

// Los SVG de simple-icons no traen `fill` en la raíz: se lo añadimos para poder
// pintarlos en blanco (currentColor) sobre la insignia de color de marca.
function tint(svg: string): string {
  if (svg.includes('fill="currentColor"')) return svg
  return svg.replace('<svg ', '<svg fill="currentColor" ')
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
  const brandSvg = BRAND_ICONS[service.id]
  const tinted = useMemo(() => (brandSvg ? tint(brandSvg) : null), [brandSvg])
  const r = radius ?? 8

  // 1) Icono de marca embebido (offline, siempre disponible, mismo aspecto para todos).
  if (tinted) {
    return (
      <div
        className="service-icon"
        style={{ width: size, height: size, background: service.color, borderRadius: r, padding: size * 0.22 }}
        dangerouslySetInnerHTML={{ __html: tinted }}
      />
    )
  }

  // 2) Sin icono de marca embebido (p.ej. LinkedIn, Slack, Outlook, Skype — su paquete
  //    de iconos no los incluye por política de marcas registradas): probamos el favicon
  //    real del sitio, que suele acertar igualmente.
  if (!faviconFailed) {
    return (
      <img
        className="service-icon"
        src={`https://www.google.com/s2/favicons?domain=${service.domain}&sz=128`}
        alt={service.name}
        width={size}
        height={size}
        style={{ borderRadius: r }}
        onError={() => setFaviconFailed(true)}
      />
    )
  }

  // 3) Último recurso: iniciales sobre el color de marca.
  return (
    <div
      className="service-icon"
      style={{ width: size, height: size, background: service.color, borderRadius: r, fontSize: size * 0.4 }}
    >
      {initials(service.name)}
    </div>
  )
}
