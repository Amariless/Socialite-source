import { app, webContents } from 'electron'
import { readFileSync } from 'fs'
import type { ResourceItem, ResourceReport } from '../shared/types'

// En Linux la memoria "residente" cuenta varias veces las páginas compartidas entre
// procesos; la proporcional (PSS) suma lo que de verdad ocupa la app.
function memoryKB(pid: number, workingSetKB: number): number {
  if (process.platform !== 'linux') return workingSetKB
  try {
    const line = readFileSync(`/proc/${pid}/smaps_rollup`, 'utf-8').split('\n').find((l) => l.startsWith('Pss:'))
    return line ? Number(line.split(/\s+/)[1]) || workingSetKB : workingSetKB
  } catch {
    return workingSetKB
  }
}

export interface PageOwner {
  profileId: string
  instanceId: string
  free: boolean
}

export function collectMetrics(ownerOf: (wc: Electron.WebContents) => PageOwner | undefined, extraPages: { instanceId: string; profileId: string; wc: Electron.WebContents }[] = []): ResourceReport {
  const byPid = new Map<number, { mb: number; cpu: number }>()
  let totalMB = 0
  for (const m of app.getAppMetrics()) {
    const mb = memoryKB(m.pid, m.memory.workingSetSize) / 1024
    totalMB += mb
    byPid.set(m.pid, { mb, cpu: m.cpu.percentCPUUsage })
  }

  const pages: { wc: Electron.WebContents; owner: PageOwner }[] = []
  for (const wc of webContents.getAllWebContents()) {
    if (wc.isDestroyed() || wc.getType() !== 'webview') continue
    const owner = ownerOf(wc)
    if (owner) pages.push({ wc, owner })
  }
  for (const e of extraPages) if (!e.wc.isDestroyed()) pages.push({ wc: e.wc, owner: { profileId: e.profileId, instanceId: e.instanceId, free: false } })

  // Varias páginas pueden compartir proceso: el gasto se reparte entre ellas.
  const sharing = new Map<number, number>()
  for (const p of pages) sharing.set(p.wc.getOSProcessId(), (sharing.get(p.wc.getOSProcessId()) ?? 0) + 1)

  let pagesMB = 0
  const counted = new Set<number>()
  const items: ResourceItem[] = pages.map(({ wc, owner }) => {
    const pid = wc.getOSProcessId()
    const proc = byPid.get(pid)
    const n = sharing.get(pid) ?? 1
    if (proc && !counted.has(pid)) {
      counted.add(pid)
      pagesMB += proc.mb
    }
    return {
      wcId: wc.id,
      kind: owner.free ? 'tab' : 'service',
      profileId: owner.profileId,
      instanceId: owner.instanceId,
      memoryMB: Math.round((proc?.mb ?? 0) / n),
      cpu: Math.round(((proc?.cpu ?? 0) / n) * 10) / 10
    }
  })
  return { items, totalMB: Math.round(totalMB), otherMB: Math.max(0, Math.round(totalMB - pagesMB)) }
}
