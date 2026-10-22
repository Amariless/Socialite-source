import { session } from 'electron'

// El user-agent por defecto de Electron trae de más: además de " Electron/x.y.z" al
// final, inserta "<nombre-de-la-app>/<versión>" (p.ej. "socialite/0.1.0") justo antes
// de "Chrome/…". Sitios como WhatsApp Web parsean el UA esperando el formato exacto de
// Chrome real y ese token de más rompe su detección, mostrando avisos de "actualiza tu
// navegador" o dejando la app colgada en la carga inicial. En vez de intentar "limpiar"
// tokens conocidos uno a uno (fragil: cambia de mayúsculas, de orden…), reconstruimos un
// user-agent de Chrome de libro desde cero, usando solo el SO real y la versión de
// Chrome real que trae el Electron instalado.
export function sanitizedUserAgent(): string {
  const raw = session.defaultSession.getUserAgent()
  const osInfo = raw.match(/^Mozilla\/5\.0 \(([^)]+)\)/)?.[1] ?? 'X11; Linux x86_64'
  const chromeVersion = raw.match(/Chrome\/(\S+)/)?.[1] ?? '130.0.0.0'
  return `Mozilla/5.0 (${osInfo}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${chromeVersion} Safari/537.36`
}
