import { describe, it, expect, vi } from 'vitest'

vi.mock('electron', () => ({ app: { getPath: () => '/tmp' }, screen: {} }))

import { fitBounds } from '../src/main/windowState'
import { parseXauthority, pickCookie, parseDisplay, setupRequest, internAtomRequest, getSelectionOwnerRequest } from '../src/main/compositor'

const work = { x: 0, y: 0, width: 1366, height: 728 }

describe('fitBounds', () => {
  it('recorta una ventana más grande que la pantalla', () => {
    expect(fitBounds({ x: 10, y: 10, width: 1920, height: 1080 }, work)).toEqual({ x: 0, y: 0, width: 1366, height: 728 })
  })
  it('centra cuando no hay posición', () => {
    expect(fitBounds({ width: 1000, height: 600 }, work)).toEqual({ x: 183, y: 64, width: 1000, height: 600 })
  })
  it('mete dentro una ventana que se sale por un lado', () => {
    expect(fitBounds({ x: 1200, y: 600, width: 800, height: 400 }, work)).toEqual({ x: 566, y: 328, width: 800, height: 400 })
  })
  it('respeta la zona útil con barras del sistema', () => {
    expect(fitBounds({ x: 0, y: 0, width: 500, height: 500 }, { x: 0, y: 30, width: 1366, height: 700 }).y).toBe(30)
  })
})

describe('compositor', () => {
  const entry = (family: number, address: string, number: string, name: string, data: Buffer): Buffer => {
    const part = (b: Buffer): Buffer => Buffer.concat([Buffer.from([b.length >> 8, b.length & 255]), b])
    return Buffer.concat([Buffer.from([family >> 8, family & 255]), part(Buffer.from(address)), part(Buffer.from(number)), part(Buffer.from(name)), part(data)])
  }
  it('lee ~/.Xauthority y elige la cookie de la pantalla', () => {
    const cookie = Buffer.from('0123456789abcdef')
    const file = Buffer.concat([entry(256, 'otro', '1', 'MIT-MAGIC-COOKIE-1', Buffer.alloc(16, 1)), entry(256, 'equipo', '0', 'MIT-MAGIC-COOKIE-1', cookie)])
    const entries = parseXauthority(file)
    expect(entries).toHaveLength(2)
    expect(pickCookie(entries, '0', 'equipo')?.equals(cookie)).toBe(true)
    expect(pickCookie(entries, '7', 'equipo')).toBeNull()
  })
  it('un archivo cortado no revienta', () => {
    expect(parseXauthority(Buffer.from([1, 0, 0, 9, 1]))).toEqual([])
  })
  it('entiende DISPLAY', () => {
    expect(parseDisplay(':0')).toEqual({ number: '0', screen: 0 })
    expect(parseDisplay(':12.1')).toEqual({ number: '12', screen: 1 })
    expect(parseDisplay('host:0')).toBeNull()
    expect(parseDisplay(undefined)).toBeNull()
  })
  it('las peticiones X11 tienen el tamaño alineado a 4 bytes', () => {
    expect(setupRequest('MIT-MAGIC-COOKIE-1', Buffer.alloc(16)).length % 4).toBe(0)
    const r = internAtomRequest('_NET_WM_CM_S0')
    expect(r.length % 4).toBe(0)
    expect(r.readUInt16LE(2) * 4).toBe(r.length)
    expect(getSelectionOwnerRequest(5).length).toBe(8)
  })
})
