// Qué copia de seguridad toca hacer y cuáles sobran (sin tocar disco: se prueba aparte).
const PREFIX = 'socialite-backup-'
const NAME = /^socialite-backup-\d{4}-\d{2}-\d{2}\.json$/

export const BACKUPS_KEPT = 7

const two = (n: number): string => String(n).padStart(2, '0')

// Una por día, con la fecha local en el nombre.
export function backupFileName(d: Date): string {
  return `${PREFIX}${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}.json`
}

export function backupDue(existing: string[], now: Date): boolean {
  return !existing.includes(backupFileName(now))
}

// Las más antiguas, cuando hay más de las que se guardan. Solo toca archivos con nuestro nombre.
export function backupsToDelete(existing: string[], keep = BACKUPS_KEPT): string[] {
  return existing
    .filter((n) => NAME.test(n))
    .sort()
    .reverse()
    .slice(keep)
}
