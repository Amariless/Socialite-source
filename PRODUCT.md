# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
Personas con varias cuentas y varios "lados" de la vida (personal, trabajo, ocio) que tienen abiertas muchas redes, correos y mensajeros a la vez en el escritorio (Linux y Windows). Lo usan todo el día, de fondo, y entran a mirar un aviso o a contestar. Quieren separar perfiles sin mezclar sesiones y sin que la máquina se resienta.

## Product Purpose
Socialite reúne redes sociales, correo y mensajería en una sola app de escritorio, organizada en perfiles con sesiones totalmente aisladas, con un navegador integrado para todo lo demás. Funciona bien si el usuario deja de abrir veinte pestañas, no se le cierran las sesiones y la app gasta poca memoria.

## Positioning
Frente a Ferdium, Rambox o Franz (confirmado por el autor):
- Muy ligera: duerme redes y pestañas sin usar y enseña cuánta memoria y procesador gasta cada una.
- Perfiles 100 % aislados: cada perfil y cada red tienen su propia sesión; no se comparte nada.
- Navegador integrado con pestañas, marcadores, historial y descargas, separado por perfil.

## Operating Context
- App Electron (React + TypeScript) para Linux (AppImage, pacman, deb) y Windows (instalador NSIS). Sin versión de macOS.
- Cada red se embebe en un `<webview>` con su propia partición; Outlook va en una vista nativa porque bloquea el `<webview>`.
- En Linux corre sobre X11/XWayland (`--ozone-platform=x11`).
- El código es abierto (MIT, Amariless/Socialite-source) y las descargas se publican en Amariless/Socialite. Se actualiza sola desde ahí.
- Uso prolongado en segundo plano, con bandeja del sistema y notificaciones nativas.

## Capabilities and Constraints
- Seis idiomas (español, inglés, portugués, francés, alemán, italiano); todas las cadenas deben existir en los seis con los mismos marcadores.
- Las páginas de terceros mandan: no se puede alterar su interfaz salvo con el CSS propio que elija el usuario.
- Gmail y el inicio de sesión de Google no funcionan dentro de apps embebidas; no está en el catálogo.
- El contador de no leídos sale del título de cada página, "(N)".
- Una vista nativa (WebContentsView) se dibuja siempre encima de la interfaz: los menús y diálogos deben ocultarla.
- Atajos configurables, con combinaciones reservadas (Ctrl+K, copiar/pegar…).

## Brand Commitments
- Nombre: Socialite. Icono y color de marca morado (#6c5ce7).
- Español como idioma principal del autor, con voz directa y sobria, sin jerga.
- Binding (pedido por el autor): estilo sobrio, sin degradados ni aspecto de "hecho por IA", poco desenfoque y animaciones rápidas.

## Evidence on Hand
- README del proyecto con la lista de funciones.
- README público de descargas con capturas en `docs/`, en el repositorio de descargas.
- Iconos de marca en `build/`.
- No hay testimonios, métricas de uso ni estudios con usuarios; no inventarlos.

## Product Principles
1. Gastar poco: lo que no se mira, descansa, y la app lo dice (gris = dormida).
2. Aislamiento ante todo: nada cruza entre perfiles ni entre redes, y la interfaz lo hace evidente.
3. La interfaz se retira: las páginas de las redes son lo importante; la app es el marco y debe ser silenciosa.
4. Todo se puede hacer con el teclado, y es configurable.
5. Decir la verdad: si algo no está cargado o no cuenta, la interfaz lo dice en vez de mostrar un cero engañoso.

## Accessibility & Inclusion
Objetivo confirmado: contraste WCAG AA, todo operable con teclado, foco visible y compatible con lectores de pantalla. Respeta preferencias del sistema (tema oscuro, movimiento reducido).
