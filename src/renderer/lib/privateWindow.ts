// Una ventana privada se abre con ?private=<perfil>: es la misma interfaz, fija en ese
// perfil, con sesiones en memoria y sin guardar nada (ver main/privateWindow.ts).
const params = new URLSearchParams(window.location.search)
export const PRIVATE_WINDOW_PROFILE: string | null = params.get('private')
export const isPrivateWindow = PRIVATE_WINDOW_PROFILE !== null

// Para los estilos propios de la ventana privada.
if (isPrivateWindow) document.documentElement.classList.add('private-window')
