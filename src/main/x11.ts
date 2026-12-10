// Desde Electron 38 la app se abriría en Wayland nativo. Se sigue usando X11 (XWayland):
// allí funcionan la posición de la ventana, traerla al frente desde la bandeja y el atajo
// global, y con NVIDIA evita fallos de dibujo. Hay que pasarlo al abrir; desde el código
// ya es tarde. Quien quiera probar Wayland puede abrir con --ozone-platform=wayland.
export const X11_ARG = '--ozone-platform=x11'

export function needsX11Restart(platform: NodeJS.Platform, env: NodeJS.ProcessEnv, argv: string[], packaged: boolean): boolean {
  if (platform !== 'linux' || !packaged) return false
  if (argv.some((a) => a.startsWith('--ozone-platform'))) return false
  // Sin DISPLAY no hay XWayland al que cambiarse.
  return !!env.DISPLAY && (env.XDG_SESSION_TYPE === 'wayland' || !!env.WAYLAND_DISPLAY)
}
