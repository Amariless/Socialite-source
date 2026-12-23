import { connect } from 'net'
import { readFileSync } from 'fs'
import { hostname } from 'os'

// En Linux la ventana es transparente para redondear las esquinas con CSS. Sin un
// compositor (algunos Cinnamon/XFCE/MATE con la composición apagada, o un X pelado) esa
// transparencia sale negra: ahí la ventana va opaca y con esquinas rectas. Chromium no
// dice si hay compositor, así que se pregunta al servidor X por el dueño de la selección
// _NET_WM_CM_S<pantalla>, que es lo que define la especificación EWMH. En Wayland no hace
// falta (el compositor de Wayland siempre existe) y ante cualquier duda se asume que sí hay.

interface AuthEntry {
  family: number
  address: string
  number: string
  name: string
  data: Buffer
}

// Formato de ~/.Xauthority: entradas con enteros de 16 bits en orden de red y cadenas con su longitud.
export function parseXauthority(buf: Buffer): AuthEntry[] {
  const out: AuthEntry[] = []
  let o = 0
  const str = (): Buffer | null => {
    if (o + 2 > buf.length) return null
    const n = buf.readUInt16BE(o)
    o += 2
    if (o + n > buf.length) return null
    const s = buf.subarray(o, o + n)
    o += n
    return s
  }
  while (o + 2 <= buf.length) {
    const family = buf.readUInt16BE(o)
    o += 2
    const address = str()
    const number = str()
    const name = str()
    const data = str()
    if (!address || !number || !name || !data) break
    out.push({ family, address: address.toString('latin1'), number: number.toString('latin1'), name: name.toString('latin1'), data })
  }
  return out
}

// La cookie de MIT-MAGIC-COOKIE-1 de esta pantalla local (familia 256 = local, 65535 = cualquiera).
export function pickCookie(entries: AuthEntry[], displayNumber: string, host: string): Buffer | null {
  const ok = entries.filter((e) => e.name === 'MIT-MAGIC-COOKIE-1' && (e.family === 256 || e.family === 65535) && (e.number === '' || e.number === displayNumber))
  const best = ok.find((e) => e.address === host) ?? ok[0]
  return best?.data ?? null
}

const pad4 = (n: number): number => (4 - (n % 4)) % 4

export function setupRequest(authName: string, authData: Buffer): Buffer {
  const name = Buffer.from(authName, 'latin1')
  const head = Buffer.alloc(12)
  head.write('l', 0, 'latin1')
  head.writeUInt16LE(11, 2)
  head.writeUInt16LE(0, 4)
  head.writeUInt16LE(name.length, 6)
  head.writeUInt16LE(authData.length, 8)
  return Buffer.concat([head, name, Buffer.alloc(pad4(name.length)), authData, Buffer.alloc(pad4(authData.length))])
}

export function internAtomRequest(atom: string): Buffer {
  const name = Buffer.from(atom, 'latin1')
  const total = 8 + name.length + pad4(name.length)
  const b = Buffer.alloc(total)
  b.writeUInt8(16, 0)
  b.writeUInt8(0, 1)
  b.writeUInt16LE(total / 4, 2)
  b.writeUInt16LE(name.length, 4)
  name.copy(b, 8)
  return b
}

export function getSelectionOwnerRequest(atom: number): Buffer {
  const b = Buffer.alloc(8)
  b.writeUInt8(23, 0)
  b.writeUInt16LE(2, 2)
  b.writeUInt32LE(atom, 4)
  return b
}

// ":0", ":1.0" → { number: "0", screen: 0 }; un servidor remoto (host:0) no se sondea.
export function parseDisplay(display: string | undefined): { number: string; screen: number } | null {
  const m = /^:(\d+)(?:\.(\d+))?$/.exec(display ?? '')
  return m ? { number: m[1], screen: Number(m[2] ?? 0) } : null
}

// true = hay compositor (o no se pudo saber); false = el servidor X contestó y nadie compone.
export function hasCompositor(env: NodeJS.ProcessEnv = process.env, timeoutMs = 700): Promise<boolean> {
  if (process.platform !== 'linux' || env.XDG_SESSION_TYPE === 'wayland' || env.WAYLAND_DISPLAY) return Promise.resolve(true)
  const d = parseDisplay(env.DISPLAY)
  if (!d) return Promise.resolve(true)
  return new Promise((resolve) => {
    let done = false
    const finish = (v: boolean): void => {
      if (done) return
      done = true
      clearTimeout(timer)
      sock.destroy()
      resolve(v)
    }
    const sock = connect(`/tmp/.X11-unix/X${d.number}`)
    const timer = setTimeout(() => finish(true), timeoutMs)
    let cookie: Buffer | null = null
    try {
      cookie = pickCookie(parseXauthority(readFileSync(env.XAUTHORITY || `${env.HOME ?? ''}/.Xauthority`)), d.number, hostname())
    } catch {
      /* sin archivo de autorización: se prueba sin cookie */
    }
    let acc = Buffer.alloc(0)
    let stage: 'setup' | 'atom' | 'owner' = 'setup'
    sock.on('error', () => finish(true))
    sock.on('connect', () => sock.write(setupRequest(cookie ? 'MIT-MAGIC-COOKIE-1' : '', cookie ?? Buffer.alloc(0))))
    sock.on('data', (chunk: Buffer) => {
      acc = Buffer.concat([acc, chunk])
      if (stage === 'setup') {
        if (acc.length < 8) return
        if (acc[0] !== 1) return finish(true)
        const total = 8 + acc.readUInt16LE(6) * 4
        if (acc.length < total) return
        acc = acc.subarray(total)
        stage = 'atom'
        sock.write(internAtomRequest(`_NET_WM_CM_S${d.screen}`))
      }
      if (stage === 'atom') {
        if (acc.length < 32) return
        if (acc[0] !== 1) return finish(true)
        const atom = acc.readUInt32LE(8)
        acc = acc.subarray(32)
        stage = 'owner'
        sock.write(getSelectionOwnerRequest(atom))
      }
      if (stage === 'owner') {
        if (acc.length < 32) return
        if (acc[0] !== 1) return finish(true)
        finish(acc.readUInt32LE(8) !== 0)
      }
    })
  })
}
