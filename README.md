# Socialite

Todas tus redes sociales, correo y mensajería en **una sola app de escritorio nativa** — organizadas por perfiles (Personal, Trabajo…), cada uno con sesiones completamente aisladas, notificaciones configurables red por red, y soporte para extensiones tipo bloqueador de anuncios.

Construida con **Electron + React + TypeScript**. Corre en **Linux y Windows**.

## ¿Por qué escritorio y no una web app?

Facebook, WhatsApp, Instagram, Outlook, TikTok y X bloquean explícitamente que su sitio se embeba dentro de otra página (`X-Frame-Options` / CSP). Una web app normal solo podría abrirlas en pestañas nuevas. Una app de escritorio con Electron sí puede embeber cada red en su propia sesión aislada — que es exactamente lo que hace Socialite, con arquitectura similar a la de Franz/Ferdium/Rambox pero construida desde cero para este proyecto.

## Características

- **Perfiles ilimitados** (Personal, Trabajo, lo que sea), cada uno con su propio set de redes y sesiones 100% aisladas entre sí (cookies, login, almacenamiento — nada se comparte entre perfiles ni entre redes).
- **Catálogo de ~35 servicios**: WhatsApp, Messenger, Telegram, Discord, Slack, Signal, Teams, Facebook, Instagram, X, TikTok, Threads, LinkedIn, Reddit, Pinterest, Snapchat, Bluesky, Mastodon, Outlook, Proton Mail, Yahoo, iCloud Mail, YouTube, Twitch, Netflix, Google Calendar, Notion, Trello, Drive, Asana, Spotify, SoundCloud, y más.
- **Sesión persistente de verdad**: cada red usa una partición de sesión de Electron que se guarda en disco — cierras la app y al volver a abrirla sigues con la sesión iniciada, como una app nativa.
- **Notificaciones nativas del sistema operativo**, con interruptor maestro, por perfil y por red individual, además de un horario de "No molestar".
- **Extensiones de navegador**: detecta e importa automáticamente extensiones ya instaladas en Chrome/Edge/Brave/Chromium/Firefox (bloqueadores de anuncios, etc.), o permite cargar una carpeta descomprimida / un `.xpi` manualmente.
- **Seis idiomas**: español, inglés, portugués, francés, alemán e italiano. Sigue el idioma del sistema o se elige en Ajustes → General; cambia al instante.
- **Almacenamiento bajo control**: Ajustes → Privacidad muestra cuánto ocupan la caché, el código compilado y los datos sin conexión, con un botón para limpiarlos (también por red desde su menú) y un límite automático al arrancar. Las sesiones iniciadas no se tocan.
- **Bloqueo de rastreadores integrado** (sin necesidad de ninguna extensión) y bandeja del sistema, contador de no leídos en el icono de la app, inicio automático con el sistema (también en Linux, arranca en la bandeja), la ventana recuerda su tamaño y posición, exportar/importar toda la configuración, paleta de comandos (`Ctrl+K`) para saltar entre redes al instante, modo oscuro por red, hibernación de redes sin usar, modo concentración, actualizaciones desde GitHub, y más.

## Requisitos

- Node.js 18+ y npm.

## Desarrollo

```bash
npm install
npm run dev
```

## Comprobaciones

```bash
npm run typecheck      # TypeScript (main + renderer)
npm test               # pruebas unitarias (vitest): traducciones, URLs, rastreadores, atajos, horarios
```

Las traducciones viven en `src/shared/i18n/` (una por idioma). El inglés es la base: el compilador y las pruebas obligan a que los demás idiomas tengan las mismas claves y los mismos `{marcadores}`.

## Compilar para producción

```bash
npm run build          # compila main/preload/renderer
npm run dist:linux     # genera AppImage + paquete pacman (Arch/CachyOS) + .deb
npm run dist:win       # genera el instalador NSIS de Windows (necesita Windows o Wine)
npm run dist:all       # ambos
```

Los instaladores se generan en `release/`. En Arch/CachyOS, instala con:

```bash
sudo pacman -U release/Socialite-<versión>-linux-x64.pacman
```

o corre el AppImage directamente sin instalar nada (`chmod +x` primero):

```bash
chmod +x release/Socialite-<versión>-linux-x64.AppImage
./release/Socialite-<versión>-linux-x64.AppImage
```

> Compilar el target de Windows desde Linux normalmente requiere `wine` instalado, o hacerlo en una máquina/CI Windows.

## Modo desarrollo

`npm run dev` usa su propia carpeta de datos (`~/.config/socialite-dev`), así que nunca toca las sesiones de la app instalada.

## Notas de compatibilidad honestas

- **Extensiones de Firefox (`.xpi`)**: soporte experimental. Electron solo implementa el motor de extensiones de Chromium; muchas extensiones simples (sobre todo bloqueadores de anuncios) funcionan igual porque comparten el estándar WebExtensions, pero las que usan APIs exclusivas de Firefox pueden fallar.
- **Detección de no leídos**: se basa en leer el `<title>` de cada página (patrón `"(N)"`, que usan WhatsApp, Outlook, etc.). Servicios que solo actualizan el favicon (no el título) no reportarán contador, aunque sí seguirán mostrando notificaciones nativas normalmente.
- **Servicios que detectan navegadores "no estándar"**: Google y algunos otros a veces muestran avisos de "navegador no compatible" en flujos de login muy específicos (sobre todo OAuth de terceros). **Gmail no está en el catálogo**: Google bloquea a propósito el inicio de sesión dentro de cualquier navegador embebido y no hay forma legítima de evitarlo. Para esos casos, las redes de vista nativa tienen un botón que abre una ventana de un navegador real.
- No se descarga nada automáticamente desde la Chrome Web Store ni desde addons.mozilla.org — por fiabilidad y términos de servicio, las extensiones se detectan desde tu navegador ya instalado o se cargan manualmente.

## Estructura del proyecto

```
src/
  main/        proceso principal de Electron (ventana, bandeja, IPC, sesiones, extensiones)
  preload/     puente seguro (contextBridge) + script inyectado en cada red embebida
  renderer/    interfaz (React) — perfiles, barra lateral, ajustes, paleta de comandos
  shared/      tipos y catálogo de servicios compartidos
```

## Datos y diagnóstico

- Datos de la app: `~/.config/socialite` (Linux) o `%APPDATA%\socialite` (Windows). Casi todo el espacio son cachés de Chromium que se pueden limpiar desde Ajustes → Privacidad.
- Registro de errores: `<datos>/logs/socialite.log`.

## Ideas futuras

- Menú contextual nativo del SO (actualmente el de las redes es uno propio en React).
- Modo "No molestar" distinto por perfil.
- Zoom recordado por servicio, modo "always on top" en miniatura para respuestas rápidas.
