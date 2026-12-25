import { app, shell } from 'electron'
import type { DownloadItem as ElectronDownload } from 'electron'
import { existsSync, statSync } from 'fs'
import { basename, extname, join } from 'path'
import { nanoid } from 'nanoid'
import { isRunnableFile, type DownloadItem } from '../shared/browser'
import { getSettings } from './settings'

// Lista de descargas de la sesión (no se guarda entre arranques). La interfaz recibe la
// lista entera, como mucho unas cuatro veces por segundo mientras haya progreso.

const MAX_ITEMS = 50

interface Entry extends DownloadItem {
  item?: ElectronDownload
}

const records: Entry[] = []
let listener: ((items: DownloadItem[]) => void) | null = null
let timer: NodeJS.Timeout | null = null

export function onDownloadsChanged(cb: (items: DownloadItem[]) => void): void {
  listener = cb
}

export function listDownloads(): DownloadItem[] {
  return records.map(({ item: _item, ...rest }) => rest)
}

function notifyChanged(): void {
  if (timer) return
  timer = setTimeout(() => {
    timer = null
    listener?.(listDownloads())
  }, 250)
}

// "informe.pdf" → "informe (1).pdf" si ya existe, para no pisar nada.
function uniquePath(dir: string, rawName: string): string {
  const name = basename(rawName).replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').trim() || 'download'
  const ext = extname(name)
  const stem = ext ? name.slice(0, -ext.length) : name
  let candidate = join(dir, name)
  // Las que están bajando aún no existen en disco (Chromium usa un temporal): también cuentan.
  const taken = (path: string): boolean => existsSync(path) || records.some((r) => r.state === 'progressing' && r.path === path)
  for (let i = 1; taken(candidate) && i < 1000; i++) candidate = join(dir, `${stem} (${i})${ext}`)
  return candidate
}

function downloadDir(): string {
  const chosen = getSettings().downloadFolder
  try {
    if (chosen && statSync(chosen).isDirectory()) return chosen
  } catch {
    /* la carpeta elegida ya no existe: se usa la del sistema */
  }
  return app.getPath('downloads')
}

export function trackDownload(item: ElectronDownload, onCompleted: (name: string, path: string) => void): void {
  const record: Entry = {
    id: nanoid(8),
    name: item.getFilename(),
    url: item.getURL(),
    path: '',
    received: 0,
    total: item.getTotalBytes(),
    state: 'progressing',
    startedAt: Date.now(),
    item
  }
  if (!getSettings().askDownloadLocation) {
    record.path = uniquePath(downloadDir(), item.getFilename())
    item.setSavePath(record.path)
  }
  records.unshift(record)
  if (records.length > MAX_ITEMS) records.length = MAX_ITEMS

  item.on('updated', () => {
    record.received = item.getReceivedBytes()
    record.total = item.getTotalBytes()
    record.path = item.getSavePath() || record.path
    if (record.path) record.name = basename(record.path)
    notifyChanged()
  })
  item.once('done', (_e, state) => {
    record.received = item.getReceivedBytes()
    record.path = item.getSavePath() || record.path
    if (record.path) record.name = basename(record.path)
    record.state = state === 'completed' ? 'completed' : state === 'cancelled' ? 'cancelled' : 'interrupted'
    record.item = undefined
    notifyChanged()
    if (state === 'completed') onCompleted(record.name, record.path)
  })
}

export function hasActiveDownloads(): boolean {
  return records.some((r) => r.state === 'progressing')
}

function find(id: string): Entry | undefined {
  return records.find((r) => r.id === id)
}

export function openDownload(id: string): void {
  const r = find(id)
  if (!r || r.state !== 'completed' || !existsSync(r.path)) return
  // Un ejecutable o script no se lanza desde aquí: se enseña en su carpeta.
  if (isRunnableFile(r.path)) shell.showItemInFolder(r.path)
  else void shell.openPath(r.path)
}

export function showDownload(id: string): void {
  const r = find(id)
  if (r?.path && existsSync(r.path)) shell.showItemInFolder(r.path)
}

export function cancelDownload(id: string): void {
  find(id)?.item?.cancel()
}

export function removeDownload(id: string): void {
  const i = records.findIndex((r) => r.id === id)
  if (i < 0) return
  records[i].item?.cancel()
  records.splice(i, 1)
  notifyChanged()
}

export function clearFinishedDownloads(): void {
  for (let i = records.length - 1; i >= 0; i--) if (records[i].state !== 'progressing') records.splice(i, 1)
  notifyChanged()
}
