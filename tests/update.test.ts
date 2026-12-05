import { mkdtempSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { createRequire } from 'module'
import { describe, expect, it } from 'vitest'
import { detectInstallKind } from '../src/main/linuxPackage'

const none = (): boolean => false

describe('cómo está instalada la app', () => {
  const dir = mkdtempSync(join(tmpdir(), 'socialite-pkg-'))
  const detect = (env: NodeJS.ProcessEnv, owned = none, platform: NodeJS.Platform = 'linux'): string =>
    detectInstallKind(platform, env, '/opt/Socialite/socialite', dir, owned)

  it('pacman manda aunque se herede APPIMAGE de otro programa', () => {
    expect(detect({ APPIMAGE: '/tmp/otro.AppImage' }, () => true)).toBe('pacman')
  })
  it('AppImage, copia suelta, deb y Windows', () => {
    expect(detect({ APPIMAGE: '/x/Socialite.AppImage' })).toBe('appimage')
    expect(detect({})).toBe('unknown')
    writeFileSync(join(dir, 'package-type'), 'deb\n')
    expect(detect({})).toBe('deb')
    expect(detect({}, none, 'win32')).toBe('native')
    rmSync(dir, { recursive: true, force: true })
  })
})

describe('latest-linux.yml', () => {
  const addPacman = createRequire(__filename)('../build/pacman-update-info.cjs').default

  it('añade el paquete de pacman con su suma y deja el resto igual', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'socialite-yml-'))
    const file = join(dir, 'Socialite-1.0.0-linux-x64.pacman')
    writeFileSync(file, 'paquete')
    const pacman: Record<string, unknown> = { file }
    await addPacman(pacman)
    expect(pacman.isWriteUpdateInfo).toBe(true)
    expect(pacman.updateInfo).toMatchObject({ size: 7, sha512: expect.stringMatching(/==$/) })
    const other: Record<string, unknown> = { file: join(dir, 'x.exe') }
    await addPacman(other)
    expect(other).toEqual({ file: join(dir, 'x.exe') })
    rmSync(dir, { recursive: true, force: true })
  })
})
