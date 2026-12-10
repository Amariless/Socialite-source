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
- **Almacenamiento bajo control**: Ajustes → Privacidad y datos muestra cuánto ocupan la caché, el código compilado y los datos sin conexión, con un botón para limpiarlos (también por red desde su menú) y un límite automático al arrancar. Las sesiones iniciadas no se tocan.
- **Navegador integrado**: pestañas (ancladas, silenciables, reordenables, privadas con `Ctrl+Shift+N`, con lista y búsqueda en `Ctrl+Shift+A` cuando son muchas), marcadores con barra e importar/exportar HTML, historial por perfil, sugerencias que cambian mientras escribes (marcadores, historial y las del buscador), buscador a elegir (Google, DuckDuckGo, Bing, Brave, Yahoo, Ecosia, Startpage o uno propio), pestaña nueva con accesos fijados, reloj y fondo a elegir (color o tu imagen), descargas con progreso, buscar en la página, imprimir y restaurar las últimas pestañas al abrir. Si una página no carga, dice por qué y deja reintentar o buscar. Cada perfil tiene sus propias pestañas. Todo se ajusta en Ajustes → Navegador.
- **Zoom** en redes y páginas con `Ctrl` + rueda del ratón o `Ctrl` `+` / `-` / `0`, con indicador en la barra; se recuerda por sitio (navegador) y por red.
- **Inicio con lo pendiente**: los mensajes sin leer de todos los perfiles, la red en la que estabas, las recientes y las pestañas abiertas. Solo cuentan las redes cargadas, y lo dice. Al cambiar de perfil vuelves a su última red; pulsar el perfil en el que ya estás lleva a su inicio.
- **Buscar en todo con `Ctrl+K`**: redes de cualquier perfil, pestañas, marcadores, historial, ajustes, acciones, o la web.
- **Ajustes a pantalla completa y con buscador**, con el cierre de sesión por red y el almacenamiento juntos en Privacidad y datos. Quitar una red o borrar un perfil siempre pide confirmación.
- **A tu manera**: grupos plegables en la barra lateral (solo ordenan; las sesiones no cambian), estilo propio (CSS) por red, atajos de teclado configurables, ventana siempre encima, panel con la memoria y el procesador de cada red y pestaña, copia diaria de la configuración (se guardan las últimas 7) y la dirección de cada enlace al pasar el ratón.
- **Solo gasta lo que usas**: las redes y pestañas descargadas se ven en gris. Las pestañas del navegador se duermen tras un rato sin mirarlas (30 minutos por defecto, en Ajustes → Navegador) y al volver recuperan su historial, la posición y lo escrito; las ancladas, las que suenan y las que tienen texto sin enviar se quedan. Al abrir la app, las pestañas restauradas no cargan hasta que las miras. Las redes sin avisos se duermen solas; las que tienen avisos, solo si eliges «Dormir aunque tenga avisos» en su menú.
- **Bloqueo de rastreadores integrado** (sin necesidad de ninguna extensión) y bandeja del sistema, contador de no leídos en el icono de la app, inicio automático con el sistema (también en Linux, arranca en la bandeja), la ventana recuerda su tamaño y posición, exportar/importar toda la configuración, modo oscuro por red, modo concentración, actualizaciones desde GitHub, y más.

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
npm test               # pruebas unitarias (vitest): traducciones, URLs, buscador y sugerencias, marcadores, rastreadores, atajos, horarios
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

## Actualizaciones

Poco después de abrir (y cada 6 horas) Socialite mira si hay una versión nueva en
`Amariless/Socialite-Releases`. Si la hay, un aviso en la esquina ofrece actualizar: descarga,
comprueba, instala y reinicia. Con el paquete de pacman o el `.deb` pide la contraseña. También
se puede desde Ajustes → Acerca de, o desde la terminal en Linux (dentro de la sesión gráfica):

```bash
socialite --update
```

Con el AppImage el comando es `./Socialite-<versión>-linux-x86_64.AppImage --update`.

Las versiones 1.3.0 y anteriores instaladas con pacman no se detectan como actualizables: hay
que instalar una vez a mano la 1.4.0 o posterior.

Para publicar una versión: subir `version` en `package.json` y ejecutar
`GH_TOKEN=$(gh auth token) npm run release:linux` (y `release:win` en Windows). El script
`build/pacman-update-info.cjs` añade el paquete de pacman a `latest-linux.yml`.

## Modo desarrollo

`npm run dev` usa su propia carpeta de datos (`~/.config/socialite-dev`), así que nunca toca las sesiones de la app instalada.

## Notas de compatibilidad honestas

- **Extensiones de Firefox (`.xpi`)**: soporte experimental. Electron solo implementa el motor de extensiones de Chromium; muchas extensiones simples (sobre todo bloqueadores de anuncios) funcionan igual porque comparten el estándar WebExtensions, pero las que usan APIs exclusivas de Firefox pueden fallar.
- **Detección de no leídos**: se basa en leer el `<title>` de cada página (patrón `"(N)"`, que usan WhatsApp, Outlook, etc.). Servicios que solo actualizan el favicon (no el título) no reportarán contador, aunque sí seguirán mostrando notificaciones nativas normalmente.
- **Linux y Wayland**: la app usa XWayland (`--ozone-platform=x11`). El contador del icono necesita el paquete instalado (pacman o `.deb`); con el AppImage no hay `.desktop` al que asociarlo.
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

- Datos de la app: `~/.config/socialite` (Linux) o `%APPDATA%\socialite` (Windows). Casi todo el espacio son cachés de Chromium que se pueden limpiar desde Ajustes → Privacidad y datos.
- Registro de errores: `<datos>/logs/socialite.log`.

## Ideas futuras

- Menú contextual nativo del SO (actualmente el de las redes es uno propio en React).
- Modo "No molestar" distinto por perfil.
- Modo "always on top" en miniatura para respuestas rápidas.
