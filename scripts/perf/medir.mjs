// Banco de rendimiento de Socialite (Linux y Windows). No forma parte del paquete.
//
//   node scripts/perf/medir.mjs <ejecutable> <carpeta-salida> [--perfil] [--arranques=5] [--reposo=60]
//
// <ejecutable>: la compilación de lanzamiento (release/linux-unpacked/socialite o
// release/win-unpacked/Socialite.exe). Usa una carpeta de datos nueva dentro de la de salida,
// redes falsas servidas en 127.0.0.1 y sin salida a internet.
import { spawn, execFileSync } from 'node:child_process'
import { createServer } from 'node:http'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { cpus } from 'node:os'
import { crc32, deflateSync } from 'node:zlib'
import { llama } from './llama.mjs'

const args = process.argv.slice(2)
const libres = args.filter((a) => !a.startsWith('--'))
const opcion = (n, d) => args.find((a) => a.startsWith(`--${n}=`))?.split('=')[1] ?? d
if (libres.length < 2) throw new Error('uso: medir.mjs <ejecutable> <salida> [--perfil] [--arranques=5] [--reposo=60]')
const APP = resolve(libres[0])
const SALIDA = resolve(libres[1])
const PERFIL = args.includes('--perfil')
const ARRANQUES = Number(opcion('arranques', 5))
const REPOSO = Number(opcion('reposo', 60))
const WIN = process.platform === 'win32'

const DATOS = join(SALIDA, 'datos')
rmSync(DATOS, { recursive: true, force: true })
mkdirSync(DATOS, { recursive: true })

const dormir = (ms) => new Promise((r) => setTimeout(r, ms))
const mediana = (v) => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)]
const r1 = (n) => Math.round(n * 10) / 10

// ---------------------------------------------------------------- redes falsas
// Un PNG liso de 64×64, hecho aquí para no guardar un binario.
function png() {
  const trozo = (tipo, datos) => {
    const t = Buffer.concat([Buffer.from(tipo), datos])
    const b = Buffer.alloc(t.length + 8)
    b.writeUInt32BE(datos.length, 0)
    t.copy(b, 4)
    b.writeUInt32BE(crc32(t), t.length + 4)
    return b
  }
  const cabecera = Buffer.from([0, 0, 0, 64, 0, 0, 0, 64, 8, 2, 0, 0, 0])
  const filas = Buffer.concat(Array.from({ length: 64 }, () => Buffer.concat([Buffer.from([0]), Buffer.from(Array(64).fill([9, 132, 227]).flat())])))
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), trozo('IHDR', cabecera), trozo('IDAT', deflateSync(filas)), trozo('IEND', Buffer.alloc(0))])
}
const icono = png()
function paginaRed(n) {
  const filas = Array.from({ length: 800 }, (_, i) =>
    `<li><img src="/favicon.png?${i % 40}" width="32" height="32" alt=""><div><b>Persona ${i}</b><p>Mensaje de prueba número ${i} en la red ${n}, con texto suficiente para ocupar una línea.</p></div></li>`
  ).join('')
  return `<!doctype html><html><head><meta charset="utf-8"><title>(3) Red ${n}</title><link rel="icon" href="/favicon.png">
<style>body{font-family:sans-serif;margin:0}li{display:flex;gap:8px;padding:6px 12px;border-bottom:1px solid #ddd}p{margin:2px 0}</style></head>
<body><ul>${filas}</ul></body></html>`
}
const servidor = createServer((req, res) => {
  const ruta = req.url.split('?')[0]
  if (ruta === '/favicon.png' || ruta === '/favicon.ico') {
    res.writeHead(200, { 'content-type': 'image/png', 'cache-control': 'max-age=3600' })
    return res.end(icono)
  }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
  res.end(ruta.startsWith('/red/') ? paginaRed(Number(ruta.slice(5))) : `<!doctype html><title>Pagina ${ruta}</title><h1>${ruta}</h1>`)
})
await new Promise((r) => servidor.listen(0, '127.0.0.1', r))
const BASE = `http://127.0.0.1:${servidor.address().port}`

// ---------------------------------------------------------------- datos grandes
// 3 perfiles y 20 redes (10 en el primero); 5 «siempre activas»; 10 pestañas guardadas,
// 5000 entradas de historial (el máximo de la app) y 500 marcadores.
function sembrar() {
  const custom = []
  let n = 0
  const perfil = (id, name, cuantas) => ({
    id,
    name,
    icon: 'User',
    color: '#6C5CE7',
    services: Array.from({ length: cuantas }, (_, i) => {
      n += 1
      custom.push({ id: `custom-red${n}`, name: `Red ${n}`, url: `${BASE}/red/${n}`, domain: '127.0.0.1', category: 'Personalizado', color: '#0984E3', notifSupport: 'good' })
      return { instanceId: `inst${n}`, catalogId: `custom-red${n}`, notificationsEnabled: true, order: i, keepAlive: id === 'p1' && i < 5 }
    })
  })
  const profiles = [perfil('p1', 'Uno', 10), perfil('p2', 'Dos', 5), perfil('p3', 'Tres', 5)]
  writeFileSync(
    join(DATOS, 'socialite-config.json'),
    JSON.stringify({
      profiles,
      customServices: custom,
      extensions: [],
      version: 1,
      settings: {
        theme: 'dark', language: 'es', cacheLimitMB: 500, startAtLogin: false, minimizeToTray: true, closeToTray: true,
        globalNotifications: true, focusOnNotificationClick: false, soundEnabled: false, blockTrackers: true, spellcheck: true,
        dnd: { enabled: false, start: '22:00', end: '08:00', days: [0, 1, 2, 3, 4, 5, 6] }, focusUntil: 0,
        hibernateAfterMinutes: 30, tabSleepMinutes: 30, shortcuts: {}, alwaysOnTop: false, autoBackup: true,
        browserDarkMode: 'off', defaultZoom: 1, activeProfileId: 'p1', sidebarWidth: 256, sidebarCollapsed: false,
        externalBrowserPath: '', searchEngine: 'google', customSearchUrl: '', searchSuggestions: true,
        showBookmarksBar: true, saveHistory: true, startupTabs: 'restore', askDownloadLocation: false,
        downloadFolder: join(DATOS, 'descargas'), newTabBg: 'default', newTabClock: true, newTabFrequent: true, welcomeDone: true
      }
    })
  )
  const ahora = Date.now()
  const history = Array.from({ length: 5000 }, (_, i) => ({
    id: `h${i}`, profileId: 'p1', url: `${BASE}/pagina/${i}/articulo-de-prueba`, title: `Artículo de prueba ${i} sobre música, viajes y recetas`,
    lastVisit: ahora - i * 7 * 60_000, visits: 1 + (i % 9)
  }))
  const bookmarks = Array.from({ length: 500 }, (_, i) => ({ id: `b${i}`, profileId: 'p1', url: `${BASE}/marcador/${i}`, title: `Marcador ${i} de prueba`, createdAt: ahora - i }))
  const session = Array.from({ length: 10 }, (_, i) => ({ profileId: 'p1', url: `${BASE}/pestana/${i}`, title: `Pestaña ${i}`, pinned: false }))
  writeFileSync(join(DATOS, 'browser-data.json'), JSON.stringify({ bookmarks, history, session, shortcuts: [], favicons: {}, zoom: {} }))
}

// ---------------------------------------------------------------- procesos (SO)
function procesosLinux(raiz) {
  const todos = new Map()
  for (const d of readdirSync('/proc')) {
    if (!/^\d+$/.test(d)) continue
    try {
      const s = readFileSync(`/proc/${d}/stat`, 'utf8')
      const c = s.slice(s.lastIndexOf(')') + 2).split(' ')
      todos.set(Number(d), { pid: Number(d), ppid: Number(c[1]), cpuMs: (Number(c[11]) + Number(c[12])) * 10 })
    } catch {
      /* ya no está */
    }
  }
  const dentro = new Set([raiz])
  for (let crecio = true; crecio; ) {
    crecio = false
    for (const p of todos.values()) if (!dentro.has(p.pid) && dentro.has(p.ppid)) (dentro.add(p.pid), (crecio = true))
  }
  const lista = []
  for (const pid of dentro) {
    const p = todos.get(pid)
    if (!p) continue
    try {
      const cmd = readFileSync(`/proc/${pid}/cmdline`, 'utf8').replace(/\0/g, ' ')
      let cambios = 0
      for (const t of readdirSync(`/proc/${pid}/task`)) {
        const m = /^voluntary_ctxt_switches:\s+(\d+)/m.exec(readFileSync(`/proc/${pid}/task/${t}/status`, 'utf8'))
        cambios += m ? Number(m[1]) : 0
      }
      const pss = /^Pss:\s+(\d+)/m.exec(readFileSync(`/proc/${pid}/smaps_rollup`, 'utf8'))
      lista.push({ ...p, cmd, cambios, memMB: pss ? Number(pss[1]) / 1024 : 0 })
    } catch {
      /* ya no está */
    }
  }
  return lista
}

function procesosWindows(raiz) {
  const guion = `$p = Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,KernelModeTime,UserModeTime,CommandLine
$m = @{}; Get-CimInstance Win32_PerfRawData_PerfProc_Process | ForEach-Object { $m[[string]$_.IDProcess] = $_.WorkingSetPrivate }
$c = @{}; Get-CimInstance Win32_PerfRawData_PerfProc_Thread | ForEach-Object { $c[[string]$_.IDProcess] += $_.ContextSwitchesPersec }
@{ p = @($p); m = $m; c = $c } | ConvertTo-Json -Depth 4 -Compress`
  const j = JSON.parse(execFileSync('powershell', ['-NoProfile', '-Command', guion], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }))
  const dentro = new Set([raiz])
  for (let crecio = true; crecio; ) {
    crecio = false
    for (const p of j.p) if (!dentro.has(p.ProcessId) && dentro.has(p.ParentProcessId)) (dentro.add(p.ProcessId), (crecio = true))
  }
  return j.p
    .filter((p) => dentro.has(p.ProcessId))
    .map((p) => ({
      pid: p.ProcessId,
      ppid: p.ParentProcessId,
      cmd: p.CommandLine ?? '',
      cpuMs: (Number(p.KernelModeTime) + Number(p.UserModeTime)) / 10_000,
      cambios: Number(j.c[p.ProcessId] ?? 0),
      memMB: Number(j.m[p.ProcessId] ?? 0) / 1048576
    }))
}
const procesos = WIN ? procesosWindows : procesosLinux

function clase(p, raiz) {
  if (p.pid === raiz) return 'principal'
  const t = /--type=([\w-]+)/.exec(p.cmd)?.[1]
  if (t === 'renderer') return 'pagina'
  if (t === 'gpu-process') return 'gpu'
  if (t === 'zygote') return 'zygote'
  return t ?? 'otro'
}

function memoria(raiz) {
  const por = {}
  const paginas = []
  let total = 0
  let n = 0
  for (const p of procesos(raiz)) {
    const c = clase(p, raiz)
    por[c] = (por[c] ?? 0) + p.memMB
    if (c === 'pagina') paginas.push(Math.round(p.memMB))
    total += p.memMB
    n += 1
  }
  for (const k of Object.keys(por)) por[k] = Math.round(por[k])
  return { totalMB: Math.round(total), procesos: n, porClase: por, paginasMB: paginas.sort((a, b) => b - a) }
}

async function reposo(raiz, segundos) {
  const antes = new Map(procesos(raiz).map((p) => [p.pid, p]))
  const t0 = Date.now()
  await dormir(segundos * 1000)
  const despues = procesos(raiz)
  const s = (Date.now() - t0) / 1000
  const cpu = {}
  const desp = {}
  let cpuTotal = 0
  let despTotal = 0
  for (const p of despues) {
    const a = antes.get(p.pid)
    if (!a) continue
    const c = clase(p, raiz)
    const u = (p.cpuMs - a.cpuMs) / 10 / s
    const d = Math.max(0, p.cambios - a.cambios) / s
    cpu[c] = (cpu[c] ?? 0) + u
    desp[c] = (desp[c] ?? 0) + d
    cpuTotal += u
    despTotal += d
  }
  for (const k of Object.keys(cpu)) (cpu[k] = r1(cpu[k]), (desp[k] = Math.round(desp[k])))
  return { segundos: Math.round(s), cpuPct: r1(cpuTotal), despertaresPorS: Math.round(despTotal), cpuPorClase: cpu, despertaresPorClase: desp }
}

// ---------------------------------------------------------------- CDP
function cdp(url) {
  return new Promise((listo, error) => {
    const ws = new WebSocket(url)
    let id = 0
    const espera = new Map()
    const oyentes = []
    ws.onerror = () => error(new Error(`sin conexión con ${url}`))
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data)
      if (m.id && espera.has(m.id)) {
        const { ok, mal } = espera.get(m.id)
        espera.delete(m.id)
        m.error ? mal(new Error(m.error.message)) : ok(m.result)
      } else for (const f of oyentes) f(m)
    }
    const enviar = (method, params = {}, sessionId) =>
      new Promise((ok, mal) => {
        espera.set(++id, { ok, mal })
        ws.send(JSON.stringify({ id, method, params, sessionId }))
      })
    ws.onopen = () => listo({ enviar, oir: (f) => oyentes.push(f), cerrar: () => ws.close() })
  })
}

// ---------------------------------------------------------------- la app
async function lanzar({ inspeccionar = false } = {}) {
  const puerto = join(DATOS, 'DevToolsActivePort')
  rmSync(puerto, { force: true })
  rmSync(join(DATOS, 'socialite.pid'), { force: true })
  const t0 = Date.now()
  const hijo = spawn(
    APP,
    [
      `--user-data-dir=${DATOS}`,
      '--remote-debugging-port=0',
      '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
      ...(WIN ? [] : ['--ozone-platform=x11']),
      ...(inspeccionar ? ['--inspect=0'] : [])
    ],
    { stdio: ['ignore', 'pipe', 'pipe'] }
  )
  let salida = ''
  hijo.stderr.on('data', (d) => (salida += d))
  hijo.stdout.on('data', (d) => (salida += d))

  const hasta = async (que, ms = 30_000, nombre = 'algo') => {
    const fin = Date.now() + ms
    for (;;) {
      const v = await que()
      if (v) return v
      if (hijo.exitCode !== null) throw new Error(`la app salió (${hijo.exitCode}) esperando ${nombre}\n${salida.slice(-2000)}`)
      if (Date.now() > fin) throw new Error(`tiempo agotado: ${nombre}\n${salida.slice(-2000)}`)
      await dormir(25)
    }
  }
  const lineas = await hasta(() => existsSync(puerto) && readFileSync(puerto, 'utf8').split('\n').filter(Boolean).length === 2 && readFileSync(puerto, 'utf8').split('\n'), 30_000, 'el puerto de depuración')
  const nav = await cdp(`ws://127.0.0.1:${lineas[0]}${lineas[1]}`)
  const ui = await hasta(async () => (await nav.enviar('Target.getTargets')).targetInfos.find((t) => t.type === 'page' && /renderer[/\\]index\.html/.test(t.url)), 30_000, 'la ventana')
  const { sessionId } = await nav.enviar('Target.attachToTarget', { targetId: ui.targetId, flatten: true })
  const enviar = (m, p) => nav.enviar(m, p, sessionId)
  await enviar('Runtime.enable')
  await enviar('Performance.enable', { timeDomain: 'timeTicks' })
  const ev = async (expression) => {
    const r = await enviar('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
    if (r.exceptionDetails) throw new Error(`${expression.slice(0, 120)}: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`)
    return r.result.value
  }
  let principal = null
  if (inspeccionar) {
    const url = await hasta(() => /ws:\/\/127\.0\.0\.1:\d+\/[\w-]+/.exec(salida)?.[0], 10_000, 'el inspector del proceso principal')
    principal = await cdp(url)
  }

  return {
    t0,
    pid: hijo.pid,
    ev,
    enviar,
    principal,
    hasta,
    esperar: (expr, ms, nombre) => hasta(() => ev(expr).catch(() => false), ms, nombre ?? expr),
    salida: () => salida,
    async cerrar() {
      await ev('window.socialite.quit()').catch(() => undefined)
      const fin = Date.now() + 4000
      while (hijo.exitCode === null && Date.now() < fin) await dormir(50)
      if (hijo.exitCode === null) {
        if (WIN) execFileSync('taskkill', ['/pid', String(hijo.pid), '/t', '/f'], { stdio: 'ignore' })
        else hijo.kill('SIGTERM')
        await dormir(1500)
        if (hijo.exitCode === null) hijo.kill('SIGKILL')
      }
      nav.cerrar()
      principal?.cerrar()
      await dormir(500)
    }
  }
}

// ---------------------------------------------------------------- acciones
const FOTOGRAMAS = 'new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))'
const clic = (sel, i = 0) => `(() => { const e = document.querySelectorAll(${JSON.stringify(sel)})[${i}]; if (!e) return false; e.click(); return true })()`
const TECLAS = { t: ['KeyT', 84], h: ['KeyH', 72], w: ['KeyW', 87], k: ['KeyK', 75], l: ['KeyL', 76], Escape: ['Escape', 27] }
async function tecla(app, key, ctrl = true) {
  const [code, vk] = TECLAS[key]
  const base = { key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers: ctrl ? 2 : 0 }
  await app.enviar('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...base })
  await app.enviar('Input.dispatchKeyEvent', { type: 'keyUp', ...base })
}

async function metricas(app) {
  const { metrics } = await app.enviar('Performance.getMetrics')
  return Object.fromEntries(metrics.map((m) => [m.name, m.value]))
}

// Ejecuta una acción y devuelve cuánto tardó, el trabajo del hilo de la interfaz y la CPU
// de toda la app. Con --perfil deja además el perfil y el gráfico de llamas.
async function medirAccion(app, nombre, accion) {
  const perfiles = []
  if (PERFIL) {
    await app.enviar('Profiler.enable')
    await app.enviar('Profiler.setSamplingInterval', { interval: 200 })
    await app.enviar('Profiler.start')
    perfiles.push(['interfaz', async () => (await app.enviar('Profiler.stop')).profile])
    if (app.principal) {
      await app.principal.enviar('Profiler.enable')
      await app.principal.enviar('Profiler.setSamplingInterval', { interval: 200 })
      await app.principal.enviar('Profiler.start')
      perfiles.push(['principal', async () => (await app.principal.enviar('Profiler.stop')).profile])
    }
  }
  const cpu0 = new Map(procesos(app.pid).map((p) => [p.pid, p.cpuMs]))
  const m0 = await metricas(app)
  const t0 = Date.now()
  const extra = (await accion()) ?? {}
  const ms = Date.now() - t0
  const m1 = await metricas(app)
  let cpuMs = 0
  for (const p of procesos(app.pid)) cpuMs += p.cpuMs - (cpu0.get(p.pid) ?? 0)
  for (const [quien, parar] of perfiles) {
    const perfil = await parar()
    writeFileSync(join(SALIDA, `${nombre}-${quien}.cpuprofile`), JSON.stringify(perfil))
    writeFileSync(join(SALIDA, `${nombre}-${quien}.svg`), llama(perfil, `${nombre} (${quien})`))
  }
  // Para comprobar a ojo que el aspecto no cambió (con las animaciones ya acabadas).
  await dormir(600)
  writeFileSync(join(SALIDA, `${nombre}.png`), Buffer.from((await app.enviar('Page.captureScreenshot')).data, 'base64'))
  const d = (k) => Math.round((m1[k] - m0[k]) * 1000)
  return { ms, cpuAppMs: Math.round(cpuMs), interfazMs: d('TaskDuration'), jsMs: d('ScriptDuration'), estiloMs: d('RecalcStyleDuration'), maquetaMs: d('LayoutDuration'), nodos: m1.Nodes, ...extra }
}

const CARGADAS = (n) => `(() => { const w = [...document.querySelectorAll('webview')].filter(v => v.dataset.instance); return w.length >= ${n} && w.every(v => { try { return !v.isLoading() } catch { return false } }) })()`

async function medirArranque() {
  const app = await lanzar()
  try {
    await app.esperar("document.querySelectorAll('.service-item').length >= 10", 30_000, 'la barra lateral')
    const lista = Date.now() - app.t0
    const fcp = await app.ev("performance.timeOrigin + (performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? 0)")
    return { pintadoMs: Math.round(fcp - app.t0), listaMs: lista }
  } finally {
    await app.cerrar()
  }
}

async function main() {
  sembrar()
  const informe = { plataforma: process.platform, nucleos: cpus().length, ejecutable: APP }
  const guardar = () => writeFileSync(join(SALIDA, 'informe.json'), JSON.stringify(informe, null, 1))

  if (PERFIL) {
    // Arranque: proceso principal desde la primera línea y la interfaz al recargarla.
    const app = await lanzar()
    try {
      await app.esperar("document.querySelectorAll('.service-item').length >= 10")
      await app.enviar('Profiler.enable')
      await app.enviar('Profiler.setSamplingInterval', { interval: 100 })
      await app.enviar('Profiler.start')
      await app.enviar('Page.enable')
      await app.enviar('Page.reload')
      await dormir(300)
      await app.esperar("document.querySelectorAll('.service-item').length >= 10")
      await app.ev(FOTOGRAMAS)
      const { profile } = await app.enviar('Profiler.stop')
      writeFileSync(join(SALIDA, 'arranque-interfaz.cpuprofile'), JSON.stringify(profile))
      writeFileSync(join(SALIDA, 'arranque-interfaz.svg'), llama(profile, 'arranque (interfaz)'))
    } finally {
      await app.cerrar()
    }
  }

  // 1. Arranque (el primero crea cachés y no cuenta).
  await medirArranque()
  const arranques = []
  for (let i = 0; i < ARRANQUES; i++) arranques.push(await medirArranque())
  informe.arranque = Object.fromEntries(Object.keys(arranques[0]).map((k) => [k, mediana(arranques.map((a) => a[k]))]))
  informe.arranques = arranques
  guardar()

  // 2. Reposo y acciones en una misma sesión.
  const app = await lanzar({ inspeccionar: PERFIL })
  try {
    await app.esperar(CARGADAS(5), 60_000, '5 redes cargadas')
    await dormir(45_000) // que acaben los trabajos de arranque (copias a los 30 s)
    informe.reposo5 = await reposo(app.pid, REPOSO)
    informe.memoria5 = memoria(app.pid)
    guardar()

    informe.acciones = {}
    const acc = async (nombre, f) => {
      informe.acciones[nombre] = await medirAccion(app, nombre, f)
      guardar()
      await dormir(1500)
    }

    await acc('abrir-10-redes', async () => {
      for (let i = 0; i < 10; i++) {
        await app.ev(clic('.service-item', i))
        await app.esperar(CARGADAS(Math.max(5, i + 1)), 30_000, `red ${i + 1}`)
        await app.ev(FOTOGRAMAS)
      }
    })
    await dormir(5000)
    informe.memoria10 = memoria(app.pid)

    await acc('cambiar-red-40', async () => {
      const t = []
      for (let i = 0; i < 40; i++) {
        const t0 = Date.now()
        await app.ev(clic('.service-item', i % 10))
        await app.ev(FOTOGRAMAS)
        t.push(Date.now() - t0)
      }
      return { porCambioMs: mediana(t) }
    })

    await tecla(app, 't')
    await app.esperar("!!document.querySelector('.browser-tab, .tab-strip')", 10_000, 'pestaña nueva')
    await dormir(1500)

    await acc('abrir-historial-5000', async () => {
      await tecla(app, 'h')
      await app.esperar("document.querySelectorAll('.history-group').length > 0", 30_000, 'el historial')
      await app.ev(FOTOGRAMAS)
    })

    await acc('escribir-direccion', async () => {
      await tecla(app, 't')
      await app.ev(FOTOGRAMAS)
      await tecla(app, 'l')
      await dormir(100)
      const t = []
      for (const letra of 'articulo de prueba 42') {
        const t0 = Date.now()
        await app.enviar('Input.insertText', { text: letra })
        await app.ev(FOTOGRAMAS)
        t.push(Date.now() - t0)
        await dormir(120)
      }
      await dormir(400)
      return { porLetraMs: mediana(t), sugerencias: await app.ev("document.querySelectorAll('.address-suggest [role=option]').length") }
    })
    await tecla(app, 'Escape', false)

    await acc('paleta', async () => {
      await tecla(app, 'k')
      await app.esperar("!!document.querySelector('.command-input')", 10_000, 'la paleta')
      await app.ev("document.querySelector('.command-input').focus()")
      for (const letra of 'articulo 12') {
        await app.enviar('Input.insertText', { text: letra })
        await app.ev(FOTOGRAMAS)
        await dormir(120)
      }
      await dormir(400)
      return { resultados: await app.ev("document.querySelectorAll('.command-item').length") }
    })
    await tecla(app, 'Escape', false)
    await dormir(500)

    await acc('abrir-ajustes', async () => {
      await app.ev(clic('.profile-rail .rail-spacer ~ .rail-btn'))
      await app.esperar("!!document.querySelector('.settings-view')", 10_000, 'los ajustes')
      await app.ev(FOTOGRAMAS)
    })
    await app.ev(clic('.profile-rail .rail-spacer ~ .rail-btn'))

    await acc('pestanas-10', async () => {
      for (let i = 0; i < 10; i++) {
        await tecla(app, 't')
        await app.ev(FOTOGRAMAS)
      }
      await dormir(500)
      for (let i = 0; i < 10; i++) {
        await tecla(app, 'w')
        await app.ev(FOTOGRAMAS)
        await dormir(150)
      }
    })

    await app.ev(clic('.service-item', 0))
    await dormir(10_000)
    informe.reposo10 = await reposo(app.pid, REPOSO)
    informe.memoriaTrasUso = memoria(app.pid)
    // Cuánto de eso es memoria viva de la interfaz y cuánto basura sin recoger.
    const monton = async () => Math.round((await metricas(app)).JSHeapUsedSize / 1048576)
    const antesDeRecoger = await monton()
    await app.enviar('HeapProfiler.collectGarbage')
    await dormir(3000)
    informe.montonInterfazMB = { sinRecoger: antesDeRecoger, recogido: await monton(), paginasTrasRecoger: memoria(app.pid).paginasMB[0], nodos: (await metricas(app)).Nodes }
    await app.ev('window.socialite.closeWindow()')
    await dormir(10_000)
    informe.reposoOculta = await reposo(app.pid, REPOSO)
    informe.memoriaOculta = memoria(app.pid)
    guardar()
  } finally {
    await app.cerrar()
  }
}

try {
  await main()
  console.log(readFileSync(join(SALIDA, 'informe.json'), 'utf8'))
} finally {
  servidor.closeAllConnections()
  servidor.close()
}
