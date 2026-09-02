// Lista breve y conservadora de dominios de rastreo/publicidad de terceros.
// Objetivo: reducir carga y algo de tracking cruzado sin romper el login ni
// la funcionalidad de los propios servicios (no bloqueamos nada de 1ª parte).
export const TRACKER_DOMAINS: string[] = [
  'doubleclick.net',
  'googlesyndication.com',
  'googleadservices.com',
  'google-analytics.com',
  'googletagmanager.com',
  'googletagservices.com',
  'adservice.google.com',
  'facebook.com/tr',
  'connect.facebook.net/signals',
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
  'appsflyer.com',
  'onesignal.com',
  'pushwoosh.com'
]

export function isTrackerUrl(url: string): boolean {
  try {
    const { hostname } = new URL(url)
    return TRACKER_DOMAINS.some((d) => hostname === d || hostname.endsWith(`.${d}`) || url.includes(d))
  } catch {
    return false
  }
}
