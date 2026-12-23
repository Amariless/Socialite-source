---
name: Socialite
description: Todas tus redes, correo y mensajería en una sola app de escritorio, en perfiles aislados
colors:
  frame-tint: "#e9eaee"
  profile-violet: "#6c5ce7"
  ink: "#17181c"
  ink-soft: "#4d505a"
  ink-faint: "#5c606c"
  paper: "#ffffff"
  alert-red: "#e5484d"
  alert-red-strong: "#cd2b31"
  alert-red-text-night: "#ff7a7f"
  ok-green: "#22c55e"
  warn-amber: "#f5a524"
  link-blue: "#0094ff"
  night-app: "#1a1b1e"
  night-frame: "#242529"
  night-elevated: "#27282d"
  night-ink: "#ececef"
  night-ink-soft: "#b3b5bd"
  night-ink-faint: "#9a9da7"
typography:
  display-xl:
    fontFamily: "system-ui, 'Segoe UI Variable', 'Segoe UI', Ubuntu, Cantarell, Roboto, sans-serif"
    fontSize: "68px"
    fontWeight: 250
    lineHeight: 1.05
    letterSpacing: "-0.03em"
  display:
    fontFamily: "system-ui, 'Segoe UI Variable', 'Segoe UI', Ubuntu, Cantarell, Roboto, sans-serif"
    fontSize: "30px"
    fontWeight: 650
    lineHeight: 1.15
  heading:
    fontFamily: "system-ui, 'Segoe UI Variable', 'Segoe UI', Ubuntu, Cantarell, Roboto, sans-serif"
    fontSize: "18px"
    fontWeight: 650
    lineHeight: 1.3
  title:
    fontFamily: "system-ui, 'Segoe UI Variable', 'Segoe UI', Ubuntu, Cantarell, Roboto, sans-serif"
    fontSize: "20px"
    fontWeight: 650
    lineHeight: 1.25
  body:
    fontFamily: "system-ui, 'Segoe UI Variable', 'Segoe UI', Ubuntu, Cantarell, Roboto, sans-serif"
    fontSize: "13.5px"
    fontWeight: 500
    lineHeight: 1.45
  subtitle:
    fontFamily: "system-ui, 'Segoe UI Variable', 'Segoe UI', Ubuntu, Cantarell, Roboto, sans-serif"
    fontSize: "15px"
    fontWeight: 600
    lineHeight: 1.35
  label:
    fontFamily: "system-ui, 'Segoe UI Variable', 'Segoe UI', Ubuntu, Cantarell, Roboto, sans-serif"
    fontSize: "12px"
    fontWeight: 600
    lineHeight: 1.3
  caption:
    fontFamily: "system-ui, 'Segoe UI Variable', 'Segoe UI', Ubuntu, Cantarell, Roboto, sans-serif"
    fontSize: "11px"
    fontWeight: 500
    lineHeight: 1.3
  micro:
    fontFamily: "system-ui, 'Segoe UI Variable', 'Segoe UI', Ubuntu, Cantarell, Roboto, sans-serif"
    fontSize: "10.5px"
    fontWeight: 700
    lineHeight: 1
  mono:
    fontFamily: "monospace"
    fontSize: "12px"
    fontWeight: 400
    lineHeight: 1.5
rounded:
  xs: "4px"
  sm: "6px"
  md: "8px"
  row: "10px"
  lg: "12px"
  xl: "14px"
  2xl: "16px"
  pill: "999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
components:
  button-primary:
    backgroundColor: "{colors.profile-violet}"
    textColor: "{colors.paper}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "9px 16px"
  button-secondary:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "9px 16px"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.ink-soft}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "9px 16px"
  service-row:
    backgroundColor: "transparent"
    textColor: "{colors.ink-soft}"
    typography: "{typography.body}"
    rounded: "{rounded.row}"
    height: "42px"
    padding: "0 10px"
  service-row-active:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
  badge-unread:
    backgroundColor: "{colors.alert-red}"
    textColor: "{colors.paper}"
    rounded: "{rounded.pill}"
    height: "18px"
    padding: "0 5px"
  text-input:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    padding: "7px 10px"
  sidebar-search:
    backgroundColor: "{colors.frame-tint}"
    textColor: "{colors.ink-faint}"
    rounded: "{rounded.row}"
    height: "36px"
---

# Design System: Socialite

## Overview
**Creative North Star: "El marco silencioso"**

Socialite es el marco de un cuadro: sostiene las redes de otras personas y se retira. La interfaz propia (barra de título, riel de perfiles, panel lateral, ajustes) toma un tono suave del color del perfil activo, y todo el contenido va encima, en una tarjeta neutra. Nada compite con WhatsApp, Outlook o la página que se esté leyendo.

El sistema es sobrio y denso de forma deliberada: texto pequeño (12 a 13,5 px), filas de 42 px, bordes finos en vez de sombras, animaciones de 100 a 160 ms. Se rechaza lo que ya descartó el autor: degradados y brillos, tarjetas dentro de tarjetas con sombras pesadas, y animaciones largas o con rebote. El estado importa más que el adorno: una red dormida se ve en gris, una con avisos lleva su contador, y la interfaz nunca enseña un cero que no sea verdad.

**Key Characteristics:**
- Marco teñido por el perfil, contenido en tarjeta neutra.
- Tipografía del sistema, tamaños pequeños y pesos 500 a 650.
- Planitud: bordes de 1 px y fondos translúcidos de hover; la sombra queda para lo que flota (menús, diálogos).
- Estados visibles: gris y opacidad para lo descargado, contador rojo para lo pendiente.
- Claro y oscuro con las mismas jerarquías.

## Colors
Una paleta casi neutra con un único acento que cambia con el perfil.

### Primary
- **Violeta de perfil** (#6c5ce7): acento por defecto. Cada perfil aporta el suyo; el botón primario lo usa oscurecido un 18 % y el marco lo mezcla al 5 % (claro) o 8 % (oscuro).

### Secondary
- **Azul de enlace** (#0094ff): acento secundario, solo en enlaces e indicadores informativos.

### Neutral
- **Tinte de marco** (#e9eaee): base del marco en claro, teñida por el perfil. En oscuro, #242529.
- **Papel** (#ffffff): tarjeta de contenido, menús y diálogos. En oscuro, #1a1b1e para la app y #27282d para lo elevado.
- **Tinta** (#17181c), **tinta suave** (#4d505a) y **tinta tenue** (#5c606c): texto principal, secundario y terciario. En oscuro, #ececef, #b3b5bd y #9a9da7. La tinta tenue llega a 4,5:1 sobre el marco; sobre el buscador lateral y los atajos se usa la suave.
- **Rojo de aviso** (#e5484d): solo como tinte y borde. El **rojo fuerte** (#cd2b31) lleva los contadores y botones con texto blanco (5,3:1); como texto, #cd2b31 en claro y #ff7a7f en oscuro. En fondo, el tinte es `rgba(229,72,77,.12)`.
- **Verde** (#22c55e) y **ámbar** (#f5a524): éxito y advertencia, solo como indicador junto a texto.

### Named Rules
**The Tinted Frame Rule.** El color del perfil solo tiñe el marco y los controles primarios; el contenido siempre va sobre papel neutro.
**The Truthful Gray Rule.** Lo descargado o dormido se ve en gris (escala de grises y 45 % de opacidad), nunca oculto ni con un contador a cero que parezca real.

## Typography
**Fuente de interfaz:** la del sistema (`system-ui`, Segoe UI Variable en Windows, Ubuntu o Cantarell en Linux). La app se siente nativa en cada plataforma.
**Monoespaciada:** solo para editar CSS propio y valores técnicos.

### Hierarchy
La escala es cerrada: 10,5 · 11 · 12 · 13 · 13,5 · 15 · 18 · 20 · 30 · 68 px. No se inventan tamaños intermedios.
- **Display XL** (250, 68 px): solo el reloj de la pestaña nueva.
- **Display** (650, 30 px): encabezado de la pantalla de inicio.
- **Heading** (650, 18 px): títulos de diálogos y de ajustes.
- **Title** (650, 20 px): encabezados de sección grandes.
- **Subtitle** (600, 15 px): subtítulos y filas destacadas.
- **Body** (500, 13,5 px, 1,45): filas de la barra lateral, botones; 13 px para controles y texto de ajustes.
- **Label** (600, 12 px, 1,3): cabeceras de grupo, pestañas, texto de apoyo.
- **Caption** (500, 11 px): metadatos y atajos (`kbd`).
- **Micro** (700, 10,5 px): solo contadores.

## Layout
Marco fijo en tres franjas: barra de título (44 px), riel de perfiles (64 px) y panel lateral (256 px, redimensionable de 200 a 440 px, 60 px plegado). El resto es la tarjeta de contenido, que aloja el `<webview>` de la red, el navegador o el inicio. Espaciado en múltiplos de 4 (4, 8, 12, 16); filas de lista de 42 px. Los diálogos son de 720 px como máximo y se centran; las vistas nativas se ocultan mientras haya un menú o diálogo abierto.

## Elevation & Depth
Plano con capas tonales. El contenido se separa con bordes finos (`rgba(20,22,28,.10)`) y fondos de hover translúcidos; solo flotan los menús y diálogos.

**Shadow Vocabulary**
- `0 1px 2px rgba(16,17,22,.07)`: control pequeño elevado.
- `0 6px 20px rgba(16,17,22,.12)`: menús flotantes.
- `0 20px 48px rgba(16,17,22,.20)`: diálogos.

### Named Rules
**The Flat Until Floating Rule.** Una sombra significa "esto flota sobre la app"; las filas, tarjetas de lista y paneles fijos se separan con borde y tono, nunca con sombra.

## Shapes
Escala cerrada de radios, con su variable: 4 px (`--radius-xs`, controles diminutos), 6 px (campos), 8 px (botones y menús), 10 px (filas de la barra lateral), 12 px, 14 px (diálogos), 16 px (`--radius-2xl`) y 999 px (contadores e interruptores). Bordes de 1 px.

## Components

### Buttons
Rectángulos de 8 px con 9 × 16 px de relleno, texto de 13,5 px en peso 600.
- **Primario:** fondo del acento del perfil, texto blanco; al pasar el ratón se oscurece un 14 %.
- **Secundario:** papel con borde fuerte; el hover usa el tono translúcido.
- **Fantasma:** sin fondo, texto suave; el hover enseña el tono translúcido y sube a tinta.

### Service rows
La fila de una red mide 42 px, radio de 10 px, icono de 26 px y nombre a 13,5 px. La activa se eleva a papel con borde fino y peso 600. Las no cargadas ("dormidas") pasan a gris con el icono al 45 %. El contador va a la derecha como píldora roja de 18 px.

### Groups
Cabecera de grupo en 12 px, plegable, con el contador total si está plegado y la red activa siempre visible. Los miembros van sangrados y el bloque se separa con espacio.

### Inputs
Fondo de la app, borde fuerte, radio de 6 px y 7 × 10 px de relleno. El buscador lateral es una píldora de 36 px con tinte translúcido y el atajo `Ctrl K` como `kbd`.

### Context menus and dialogs
Menús de 230 px mínimo sobre papel, radio de 8 px y sombra grande; las acciones destructivas van en rojo. Los diálogos usan radio de 14 px y entran con una animación de 100 ms.

### Tabs
Las pestañas del navegador son planas, de 216 px como máximo, con la activa elevada a papel; las dormidas se ven grises.

## Do's and Don'ts

### Do:
- **Do** teñir solo el marco con el color del perfil y dejar el contenido sobre papel neutro.
- **Do** separar con bordes de 1 px y fondos translúcidos de hover.
- **Do** usar solo los tamaños de letra y radios de la escala; si falta uno, se añade aquí antes que en el CSS.
- **Do** mantener las transiciones entre 100 y 160 ms con `ease-out`.
- **Do** mostrar estados reales: gris para lo descargado, contador rojo para lo pendiente.
- **Do** dar a cada control un nombre accesible, foco visible y alternativa de teclado.
- **Do** probar cada pantalla en claro y en oscuro y en los seis idiomas.

### Don't:
- **Don't** usar degradados, brillos ni efecto de IA.
- **Don't** anidar tarjetas ni usar sombras grandes en elementos fijos.
- **Don't** marcar un estado con una franja de color en un lado: usa tono de fondo y contorno completos.
- **Don't** poner texto blanco sobre el rojo suave (#e5484d): usa el rojo fuerte.
- **Don't** animar con rebotes o más de 200 ms.
- **Don't** usar texto menor de 11 px ni gris tenue sobre el marco teñido sin comprobar el contraste AA.
- **Don't** dibujar ayudas flotantes de la interfaz sobre una vista nativa: quedan ocultas debajo.
