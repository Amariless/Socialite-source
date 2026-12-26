// Gráfico de llamas (SVG) a partir de un perfil de CPU de V8 (.cpuprofile).
// Uso: node scripts/perf/llama.mjs perfil.cpuprofile [salida.svg] [título]
import { readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const ancho = 1200
const fila = 16

export function llama(perfil, titulo = 'CPU') {
  const nodos = new Map(perfil.nodes.map((n) => [n.id, n]))
  const padre = new Map()
  for (const n of perfil.nodes) for (const h of n.children ?? []) padre.set(h, n.id)

  const propio = new Map()
  const deltas = perfil.timeDeltas ?? []
  ;(perfil.samples ?? []).forEach((id, i) => propio.set(id, (propio.get(id) ?? 0) + Math.max(0, deltas[i] ?? 0)))

  const nombre = (n) => {
    const f = n.callFrame
    const archivo = (f.url || '').split(/[\\/]/).pop()
    return `${f.functionName || '(anónima)'}${archivo ? ` ${archivo}:${f.lineNumber + 1}` : ''}`
  }
  // Árbol por nombre de función, sin el tiempo parado.
  const raiz = { t: 0, hijos: new Map() }
  for (const [id, us] of propio) {
    const pila = []
    for (let x = id; x !== undefined; x = padre.get(x)) pila.push(nombre(nodos.get(x)))
    pila.reverse()
    if (pila[0]?.startsWith('(root)')) pila.shift()
    if (pila[0]?.startsWith('(idle)')) continue
    let nodo = raiz
    nodo.t += us
    for (const marco of pila) {
      if (!nodo.hijos.has(marco)) nodo.hijos.set(marco, { t: 0, hijos: new Map() })
      nodo = nodo.hijos.get(marco)
      nodo.t += us
    }
  }

  const cajas = []
  let hondo = 0
  const pintar = (nodo, x, nivel) => {
    let dx = x
    for (const [marco, h] of [...nodo.hijos].sort((a, b) => a[0].localeCompare(b[0]))) {
      const w = (h.t / raiz.t) * ancho
      if (w >= 0.4) {
        hondo = Math.max(hondo, nivel + 1)
        cajas.push({ marco, x: dx, w, nivel, t: h.t })
        pintar(h, dx, nivel + 1)
      }
      dx += w
    }
  }
  if (raiz.t > 0) pintar(raiz, 0, 0)

  const alto = 34 + hondo * fila + 4
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  const color = (s) => {
    let h = 0
    for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0
    return `hsl(${10 + (h % 45)} ${65 + (h % 20)}% ${55 + (h % 12)}%)`
  }
  const cuerpo = cajas
    .map((c) => {
      const y = alto - 4 - (c.nivel + 1) * fila
      const letras = Math.floor((c.w - 6) / 6.2)
      const texto = letras > 3 ? `<text x="${(c.x + 3).toFixed(1)}" y="${y + 11.5}">${esc(c.marco.length > letras ? c.marco.slice(0, letras - 1) + '…' : c.marco)}</text>` : ''
      return `<g><title>${esc(c.marco)} — ${(c.t / 1000).toFixed(1)} ms (${((c.t / raiz.t) * 100).toFixed(1)} %)</title><rect x="${c.x.toFixed(2)}" y="${y}" width="${Math.max(c.w - 0.5, 0.3).toFixed(2)}" height="${fila - 1}" fill="${color(c.marco)}"/>${texto}</g>`
    })
    .join('\n')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${ancho}" height="${alto}" viewBox="0 0 ${ancho} ${alto}" font-family="monospace" font-size="10">
<rect width="100%" height="100%" fill="#fff"/>
<text x="8" y="20" font-size="14">${esc(titulo)} — ${(raiz.t / 1000).toFixed(0)} ms de CPU</text>
${cuerpo}
</svg>
`
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [entrada, salida = entrada.replace(/\.cpuprofile$/, '.svg'), titulo] = process.argv.slice(2)
  writeFileSync(salida, llama(JSON.parse(readFileSync(entrada, 'utf8')), titulo))
}
