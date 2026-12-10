import type { ServiceInstance } from './types'

// Grupos de la barra lateral: solo ordenan las redes de un perfil (las sesiones no se tocan).
// Un grupo aparece donde está su primera red, con todas las suyas juntas.
export interface SidebarBlock {
  group: string | null
  members: ServiceInstance[]
}

export function sidebarBlocks(services: ServiceInstance[]): SidebarBlock[] {
  const blocks: SidebarBlock[] = []
  const groups = new Map<string, SidebarBlock>()
  for (const s of [...services].sort((a, b) => a.order - b.order)) {
    if (!s.group) {
      blocks.push({ group: null, members: [s] })
      continue
    }
    const block = groups.get(s.group)
    if (block) block.members.push(s)
    else {
      const next = { group: s.group, members: [s] }
      groups.set(s.group, next)
      blocks.push(next)
    }
  }
  return blocks
}

// El orden en que se ven: es el que siguen Alt+1…9, Ctrl+Tab y las flechas.
export function displayOrder(services: ServiceInstance[]): ServiceInstance[] {
  return sidebarBlocks(services).flatMap((b) => b.members)
}

export function groupNames(services: ServiceInstance[]): string[] {
  return sidebarBlocks(services).flatMap((b) => (b.group ? [b.group] : []))
}
