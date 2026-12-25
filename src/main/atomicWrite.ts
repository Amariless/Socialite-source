import { rm, rename, writeFile } from 'fs/promises'

// Escribe en un archivo aparte y lo renombra encima: si el disco se llena o el proceso muere a
// mitad, queda el archivo anterior (o ninguno), nunca uno a medias con el nombre bueno.
export async function writeAtomic(file: string, data: string, mode?: number): Promise<void> {
  const tmp = `${file}.tmp`
  try {
    await writeFile(tmp, data, { encoding: 'utf-8', mode })
    await rename(tmp, file)
  } catch (err) {
    await rm(tmp, { force: true }).catch(() => undefined)
    throw err
  }
}
