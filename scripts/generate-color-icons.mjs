#!/usr/bin/env node
// Genera src/renderer/colorIcons.generated.ts a partir de los iconos planos a color de
// "flat-color-icons" (Icons8, MIT). A diferencia de los emoji (dibujos de una carita/objeto),
// estos son iconos de interfaz reales con paleta de color propia — lo que se pidió como
// alternativa a los emoji.
// Se ejecuta con: node scripts/generate-color-icons.mjs

import { readFileSync, writeFileSync } from 'fs'
import { fileURLToPath } from 'url'
import { dirname, join } from 'path'

const __dirname = dirname(fileURLToPath(import.meta.url))
const root = join(__dirname, '..')

// clave semántica -> nombre de archivo en flat-color-icons/svg
const MAP = {
  home: 'home',
  briefcase: 'briefcase',
  businessman: 'businessman',
  businesswoman: 'businesswoman',
  graduation: 'graduation_cap',
  diploma: 'diploma_1',
  money: 'currency_exchange',
  savings: 'safe',
  camera: 'camera',
  clapperboard: 'clapperboard',
  film: 'film',
  globe: 'globe',
  idea: 'idea',
  like: 'like',
  rating: 'rating',
  music: 'music',
  headset: 'headset',
  settings: 'settings',
  shop: 'shop',
  sports: 'sports_mode',
  puzzle: 'puzzle',
  code: 'command_line',
  database: 'database',
  key: 'key',
  calculator: 'calculator',
  calendar: 'calendar',
  podium: 'podium_with_speaker',
  support: 'support',
  factory: 'factory',
  gallery: 'gallery'
}

const entries = Object.entries(MAP).map(([key, file]) => {
  const svgPath = join(root, 'node_modules/flat-color-icons/svg', `${file}.svg`)
  let raw = readFileSync(svgPath, 'utf-8').trim()
  // Estos SVG no traen width/height propios (solo viewBox): se los añadimos para que
  // rellenen su contenedor en vez de caer al tamaño por defecto del navegador (300x150).
  if (!/\swidth=/.test(raw)) {
    raw = raw.replace('<svg ', '<svg width="100%" height="100%" ')
  }
  return [key, raw]
})

const body = entries.map(([id, svg]) => `  ${JSON.stringify(id)}: ${JSON.stringify(svg)}`).join(',\n')

const out = `// GENERADO AUTOMÁTICAMENTE por scripts/generate-color-icons.mjs — no editar a mano.
// Fuente: paquete "flat-color-icons" (Icons8, licencia MIT). Volver a generar con:
//   node scripts/generate-color-icons.mjs

export const COLOR_ICONS: Record<string, string> = {
${body}
}
`

writeFileSync(join(root, 'src/renderer/colorIcons.generated.ts'), out, 'utf-8')
console.log(`Generado colorIcons.generated.ts con ${entries.length} iconos.`)
