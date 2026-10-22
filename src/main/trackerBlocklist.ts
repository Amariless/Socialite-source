// Lista breve y conservadora de dominios de rastreo/publicidad de terceros.
// Objetivo: reducir carga y algo de tracking cruzado sin romper el login ni
// la funcionalidad de los propios servicios (no bloqueamos nada de 1ª parte).
// Los servicios de notificaciones push (OneSignal, Pushwoosh) NO están a propósito:
// bloquearlos rompía el registro de avisos de las webs cuyas notificaciones sí queremos.
const TRACKER_DOMAINS = new Set([
  'doubleclick.net',
  'googlesyndication.com',
  'googleadservices.com',
  'google-analytics.com',
  'googletagmanager.com',
  'googletagservices.com',
  'adservice.google.com',
  'scorecardresearch.com',
  'quantserve.com',
  'outbrain.com',
  'taboola.com',
  'criteo.com',
  'adnxs.com',
  'amazon-adsystem.com',
  'hotjar.com',
  'segment.io',
  'mixpanel.com',
  'branch.io',
  'appsflyer.com'
])

// Píxeles de seguimiento de un servicio de 1ª parte: se bloquean por ruta exacta, no por
// dominio (el resto de facebook.com tiene que seguir funcionando).
const TRACKER_PATHS: Array<{ host: string; pathPrefix: string }> = [
  { host: 'www.facebook.com', pathPrefix: '/tr' },
  { host: 'facebook.com', pathPrefix: '/tr' },
  { host: 'connect.facebook.net', pathPrefix: '/signals' }
]

export function isTrackerUrl(url: string): boolean {
  try {
    const { hostname, pathname } = new URL(url)
    // Se recorre el nombre de host por sufijos: a.b.doubleclick.net → b.doubleclick.net → doubleclick.net
    const parts = hostname.split('.')
    for (let i = 0; i < parts.length - 1; i++) {
      if (TRACKER_DOMAINS.has(parts.slice(i).join('.'))) return true
    }
    return TRACKER_PATHS.some((r) => hostname === r.host && (pathname === r.pathPrefix || pathname.startsWith(`${r.pathPrefix}/`)))
  } catch {
    return false
  }
}
