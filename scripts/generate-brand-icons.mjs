#!/usr/bin/env node
// Genera src/renderer/brandIcons.generated.ts a partir de los SVG de simple-icons.
// Se ejecuta una vez (o cuando se actualice la dependencia "simple-icons") con:
//   node scripts/generate-brand-icons.mjs
// Se evita importar los .svg directamente vía "?raw" de Vite para no depender de que
// TypeScript resuelva bien ese sufijo en imports profundos dentro de node_modules:
// en su lugar, se incrustan como strings ya en tiempo de generación (cero magia en runtime).

import { readFileSync, writeFileSync } from 'fs'
import { fileURLToPath } from 'url'
import { dirname, join } from 'path'

const __dirname = dirname(fileURLToPath(import.meta.url))
const root = join(__dirname, '..')

// catalogId (o alias) -> slug de simple-icons
const MAP = {
  whatsapp: 'whatsapp',
  'whatsapp-business': 'whatsapp',
  messenger: 'messenger',
  telegram: 'telegram',
  discord: 'discord',
  signal: 'signal',
  facebook: 'facebook',
  instagram: 'instagram',
  x: 'x',
  tiktok: 'tiktok',
  threads: 'threads',
  reddit: 'reddit',
  pinterest: 'pinterest',
  snapchat: 'snapchat',
  bluesky: 'bluesky',
  mastodon: 'mastodon',
  gmail: 'gmail',
  protonmail: 'protonmail',
  'icloud-mail': 'icloud',
  youtube: 'youtube',
  twitch: 'twitch',
  netflix: 'netflix',
  'twitter-video': 'youtubemusic',
  gcalendar: 'googlecalendar',
  notion: 'notion',
  trello: 'trello',
  drive: 'googledrive',
  asana: 'asana',
  spotify: 'spotify',
  soundcloud: 'soundcloud'
}

const entries = Object.entries(MAP).map(([catalogId, slug]) => {
  const svgPath = join(root, 'node_modules/simple-icons/icons', `${slug}.svg`)
  const raw = readFileSync(svgPath, 'utf-8').trim()
  return [catalogId, raw]
})

const body = entries.map(([id, svg]) => `  ${JSON.stringify(id)}: ${JSON.stringify(svg)}`).join(',\n')

const out = `// GENERADO AUTOMÁTICAMENTE por scripts/generate-brand-icons.mjs — no editar a mano.
// Fuente: paquete "simple-icons" (CC0 / dominio público). Volver a generar con:
//   node scripts/generate-brand-icons.mjs

export const BRAND_ICONS: Record<string, string> = {
${body}
}
`

writeFileSync(join(root, 'src/renderer/brandIcons.generated.ts'), out, 'utf-8')
console.log(`Generado brandIcons.generated.ts con ${entries.length} iconos.`)
