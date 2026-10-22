# Socialite

Todas tus redes sociales, correo y mensajería en **una sola app de escritorio nativa** — organizadas por perfiles (Personal, Trabajo…), cada uno con sesiones completamente aisladas, notificaciones configurables red por red, y soporte para extensiones tipo bloqueador de anuncios.

Construida con **Electron + React + TypeScript**. Corre en **Linux y Windows**.

## ¿Por qué escritorio y no una web app?

Facebook, WhatsApp, Instagram, Gmail, Outlook, TikTok y X bloquean explícitamente que su sitio se embeba dentro de otra página (`X-Frame-Options` / CSP). Una web app normal solo podría abrirlas en pestañas nuevas. Una app de escritorio con Electron sí puede embeber cada red en su propia sesión aislada — que es exactamente lo que hace Socialite, con arquitectura similar a la de Franz/Ferdium/Rambox pero construida desde cero para este proyecto.

## Características

- **Perfiles ilimitados** (Personal, Trabajo, lo que sea), cada uno con su propio set de redes y sesiones 100% aisladas entre sí (cookies, login, almacenamiento — nada se comparte entre perfiles ni entre redes).
- **Catálogo de ~35 servicios**: WhatsApp, Messenger, Telegram, Discord, Slack, Signal, Teams, Facebook, Instagram, X, TikTok, Threads, LinkedIn, Reddit, Pinterest, Snapchat, Bluesky, Mastodon, Gmail, Outlook, Proton Mail, Yahoo, iCloud Mail, YouTube, Twitch, Netflix, Google Calendar, Notion, Trello, Drive, Asana, Spotify, SoundCloud, y más.
- **Sesión persistente de verdad**: cada red usa una partición de sesión de Electron que se guarda en disco — cierras la app y al volver a abrirla sigues con la sesión iniciada, como una app nativa.
- **Notificaciones nativas del sistema operativo**, con interruptor maestro, por perfil y por red individual, además de un horario de "No molestar".
- **Extensiones de navegador**: detecta e importa automáticamente extensiones ya instaladas en Chrome/Edge/Brave/Chromium/Firefox (bloqueadores de anuncios, etc.), o permite cargar una carpeta descomprimida / un `.xpi` manualmente.
- **Bloqueo de rastreadores integrado** (sin necesidad de ninguna extensión) y bandeja del sistema, contador de no leídos en el icono de la app, inicio automático con el sistema, exportar/importar toda la configuración, paleta de comandos (`Ctrl+K`) para saltar entre redes al instante, y más.

## Requisitos

- Node.js 18+ y npm.

## Desarrollo

```bash
npm install
npm run dev
```

## Compilar para producción

```bash
npm run build          # compila main/preload/renderer
npm run dist:linux     # genera AppImage + paquete pacman (Arch/CachyOS) + .deb
npm run dist:win       # genera instalador NSIS + versión portable (necesita Windows o Wine)
npm run dist:all       # ambos
```

Los instaladores se generan en `release/`. En Arch/CachyOS, instala con:

```bash
sudo pacman -U release/socialite-0.1.0.pacman
```

o corre el AppImage directamente sin instalar nada (`chmod +x` primero):

```bash
chmod +x release/Socialite-0.1.0.AppImage
./release/Socialite-0.1.0.AppImage
```

> Compilar el target de Windows desde Linux normalmente requiere `wine` instalado, o hacerlo en una máquina/CI Windows.

## Modo desarrollo (correr tu build local en vez de la instalada)

En Ajustes → Desarrollador, apunta a la carpeta de este proyecto (donde hayas corrido `npm install` y `npm run build`) y pulsa "Cambiar a esta build". Cierra la versión instalada y abre la de esa carpeta como un proceso aparte — útil para probar cambios sin reinstalar el paquete cada vez. Para volver a la versión instalada, ábrela de nuevo desde tu lanzador de aplicaciones.

## Notas de compatibilidad honestas

- **Extensiones de Firefox (`.xpi`)**: soporte experimental. Electron solo implementa el motor de extensiones de Chromium; muchas extensiones simples (sobre todo bloqueadores de anuncios) funcionan igual porque comparten el estándar WebExtensions, pero las que usan APIs exclusivas de Firefox pueden fallar.
- **Detección de no leídos**: se basa en leer el `<title>` de cada página (patrón `"(N)"`, que usan Gmail, WhatsApp, etc.). Servicios que solo actualizan el favicon (no el título) no reportarán contador, aunque sí seguirán mostrando notificaciones nativas normalmente.
- **Servicios que detectan navegadores "no estándar"**: Google y algunos otros a veces muestran avisos de "navegador no compatible" en flujos de login muy específicos (sobre todo OAuth de terceros). La navegación directa (ej. entrar a Gmail) funciona con normalidad.
- No se descarga nada automáticamente desde la Chrome Web Store ni desde addons.mozilla.org — por fiabilidad y términos de servicio, las extensiones se detectan desde tu navegador ya instalado o se cargan manualmente.

## Estructura del proyecto

```
src/
  main/        proceso principal de Electron (ventana, bandeja, IPC, sesiones, extensiones)
  preload/     puente seguro (contextBridge) + script inyectado en cada red embebida
  renderer/    interfaz (React) — perfiles, barra lateral, ajustes, paleta de comandos
  shared/      tipos y catálogo de servicios compartidos
```

## Roadmap / ideas futuras

- Menú contextual nativo del SO (actualmente es uno propio en React).
- Auto-actualización (`electron-updater` ya está en el proyecto, falta configurar un servidor de releases).
- Zoom por servicio, modo "always on top" en miniatura para respuestas rápidas.
- Autoarranque en Linux vía archivo `.desktop` (por ahora solo implementado para Windows/macOS).
