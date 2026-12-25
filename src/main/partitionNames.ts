// Nombre de carpeta que Chromium da a una partición: en minúsculas, y solo con letras,
// números y guion bajo. Se guardan las dos variantes por si un guion ('-' de un id) se
// guarda como '_' en disco.
export function expectedDirNames(profiles: { id: string; services: { instanceId: string }[] }[], browserInstanceId: string): Set<string> {
  const names = new Set<string>()
  for (const p of profiles) {
    for (const instanceId of [...p.services.map((s) => s.instanceId), browserInstanceId]) {
      const raw = `${p.id}__${instanceId}`.toLowerCase()
      names.add(raw)
      names.add(raw.replace(/-/g, '_'))
    }
  }
  return names
}

// Las carpetas de las redes que se quitaron a propósito (`perfil__red`), con sus variantes.
export function removedDirNames(removed: string[]): Set<string> {
  const names = new Set<string>()
  for (const raw of removed.map((r) => r.toLowerCase())) {
    names.add(raw)
    names.add(raw.replace(/-/g, '_'))
  }
  return names
}

// Solo se borra lo huérfano que además se quitó a propósito: si la configuración se pierde o se
// sustituye (archivo dañado, borrado, importar otra), las demás sesiones no se tocan.
export function isDeletableDirName(name: string, expected: Set<string>, removed: Set<string>): boolean {
  return isOrphanDirName(name, expected) && removed.has(name)
}

// Una carpeta solo se considera huérfana si su nombre es inequívoco (letras, números, _ y -)
// y no corresponde a ninguna red actual: ante cualquier duda, no se borra.
export function isOrphanDirName(name: string, expected: Set<string>): boolean {
  return /^[a-z0-9_-]+$/.test(name) && !expected.has(name)
}
