import { app } from 'electron'
import { join } from 'path'
import { readFileSync, writeFileSync, unlinkSync, readlinkSync } from 'fs'

function pidFilePath(): string {
  return join(app.getPath('userData'), 'socialite.pid')
}

// requestSingleInstanceLock() por sí solo debería bastar, pero en la práctica llegaron
// a convivir dos procesos completos de Socialite (probablemente porque una
// reinstalación del paquete reemplazó el binario mientras la instancia anterior seguía
// viva, oculta en la bandeja, y el candado de Electron no lo detectó). Añadimos un
// segundo cerrojo, más tosco pero infalible: un archivo con el PID de quien tiene la
// app abierta ahora mismo. En Linux, además, comprobamos vía /proc que ese PID sigue
// siendo de verdad un proceso de Socialite y no otro programa cualquiera que haya
// reciclado ese número tras un reinicio.
export function anotherInstanceIsAlive(): boolean {
  let pid: number
  try {
    pid = parseInt(readFileSync(pidFilePath(), 'utf-8').trim(), 10)
  } catch {
    return false // no hay archivo de PID todavía: es la primera vez que se abre
  }
  if (!pid || pid === process.pid) return false
  try {
    process.kill(pid, 0) // no mata nada (señal 0): lanza si ese PID ya no existe
  } catch {
    return false
  }
  if (process.platform === 'linux') {
    try {
      return readlinkSync(`/proc/${pid}/exe`).toLowerCase().includes('socialite')
    } catch {
      return false // no pudimos confirmar de quién es ese PID -> lo damos por muerto
    }
  }
  return true
}

export function writeOwnPidFile(): void {
  try {
    writeFileSync(pidFilePath(), String(process.pid))
  } catch (err) {
    console.warn('[Socialite] no se pudo escribir el archivo de PID:', err)
  }
}

export function removeOwnPidFile(): void {
  try {
    unlinkSync(pidFilePath())
  } catch {
    // nada que borrar
  }
}
