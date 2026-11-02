import { app } from 'electron'
import { appendFileSync, mkdirSync, renameSync, statSync } from 'fs'
import { join } from 'path'

const MAX_BYTES = 512 * 1024

// Registro de errores en <userData>/logs/socialite.log (con una copia anterior .old al
// pasar de 512 KB). Sirve para diagnosticar fallos sin depender de una consola abierta.
export function logError(scope: string, err: unknown): void {
  try {
    const dir = join(app.getPath('userData'), 'logs')
    mkdirSync(dir, { recursive: true })
    const file = join(dir, 'socialite.log')
    try {
      if (statSync(file).size > MAX_BYTES) renameSync(file, `${file}.old`)
    } catch {
      /* aún no existe */
    }
    const detail = err instanceof Error ? (err.stack ?? err.message) : String(err)
    appendFileSync(file, `${new Date().toISOString()} [${scope}] ${detail}\n`)
  } catch {
    /* un fallo al registrar nunca debe provocar otro */
  }
}

// Errores que se escapan en el proceso principal: se registran en vez de abrir el diálogo
// de error de Electron (que además deja la app a medias).
export function installCrashLogging(): void {
  process.on('uncaughtException', (err) => logError('uncaughtException', err))
  process.on('unhandledRejection', (reason) => logError('unhandledRejection', reason))
  app.on('child-process-gone', (_e, details) => logError('child-process-gone', JSON.stringify(details)))
}
