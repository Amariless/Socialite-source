// Cambia el runtime del AppImage por el estático de AppImage/type2-runtime (MIT, FUSE enlazado
// dentro). El que trae electron-builder abre libfuse.so.2 al arrancar y en Ubuntu 24.04 o
// posterior (y Mint 22) esa librería no viene instalada, así que el AppImage no abría.
// Después recalcula tamaño y suma en latest-linux.yml, que usa electron-updater para verificar.
const { createHash } = require('crypto')
const fs = require('fs')
const path = require('path')

const dir = path.resolve(process.argv[2] || 'release')
const runtime = fs.readFileSync(path.join(__dirname, '..', 'build', 'appimage-runtime-x86_64'))

// Fin del ELF del runtime viejo: la tabla de secciones es lo último del archivo.
function elfEnd(buf) {
  const shoff = Number(buf.readBigUInt64LE(0x28))
  const shentsize = buf.readUInt16LE(0x3a)
  const shnum = buf.readUInt16LE(0x3c)
  return shoff + shentsize * shnum
}

const images = fs.readdirSync(dir).filter((f) => f.endsWith('.AppImage') && f.includes('x86_64'))
if (images.length === 0) throw new Error(`No hay AppImage x86_64 en ${dir}`)
for (const name of images) {
  const file = path.join(dir, name)
  const old = fs.readFileSync(file)
  if (old.subarray(0, runtime.length).equals(runtime)) continue
  const out = Buffer.concat([runtime, old.subarray(elfEnd(old))])
  fs.writeFileSync(file, out)
  fs.chmodSync(file, 0o755)
  const sha512 = createHash('sha512').update(out).digest('base64')
  const yml = path.join(dir, 'latest-linux.yml')
  if (fs.existsSync(yml)) {
    let text = fs.readFileSync(yml, 'utf8')
    // El bloque del AppImage dentro de files: y la suma de arriba, si apunta a este archivo.
    text = text.replace(new RegExp(`(url: ${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\n\\s+sha512: )[^\\n]+(\\n\\s+size: )\\d+`), `$1${sha512}$2${out.length}`)
    text = text.replace(new RegExp(`(path: ${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\nsha512: )[^\\n]+`), `$1${sha512}`)
    // El mapa de bloques del final ya no corresponde al archivo: sin él se descarga entero.
    text = text.replace(/\n\s+blockMapSize: \d+/, '')
    fs.writeFileSync(yml, text)
  }
  console.log(`Runtime estático en ${name}`)
}
