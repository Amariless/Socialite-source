import { describe, expect, it } from 'vitest'
import { buildShortcutTable, comboFromKey, conflictWith, effectiveCombos, isValidCombo, sanitizeShortcuts, shortcutForKey } from '../src/shared/shortcuts'
import { displayOrder, groupNames, sidebarBlocks } from '../src/shared/groups'
import { backupDue, backupFileName, backupsToDelete } from '../src/main/backupPlan'
import type { ServiceInstance } from '../src/shared/types'

describe('atajos configurables', () => {
  it('nombra las combinaciones igual vengan de donde vengan', () => {
    expect(comboFromKey({ key: 't', control: true })).toBe('Ctrl+T')
    expect(comboFromKey({ key: 'T', meta: true, shift: true })).toBe('Ctrl+Shift+T')
    expect(comboFromKey({ key: '+', control: true, shift: true })).toBe('Ctrl++')
    expect(comboFromKey({ key: '=', control: true })).toBe('Ctrl++')
    expect(comboFromKey({ key: 'ArrowLeft', alt: true })).toBe('Alt+Left')
    expect(comboFromKey({ key: 'Control', control: true })).toBeNull()
  })
  it('solo acepta combinaciones con Ctrl o Alt, o una tecla F', () => {
    for (const ok of ['Ctrl+T', 'Alt+Left', 'F6', 'Ctrl++', 'Ctrl+-', 'Ctrl+Alt+Shift+K']) expect(isValidCombo(ok), ok).toBe(true)
    for (const bad of ['T', 'Shift+T', 'Ctrl+Shift', '', 'Ctrl+A+B', 5]) expect(isValidCombo(bad), String(bad)).toBe(false)
  })
  it('la elegida sustituye a la de siempre', () => {
    const table = buildShortcutTable({ 'new-tab': 'Ctrl+M' })
    expect(shortcutForKey({ key: 'm', control: true }, table, false)).toBe('new-tab')
    expect(shortcutForKey({ key: 't', control: true }, table, false)).toBeNull()
  })
  it('una combinación nueva gana a la de siempre y "" la quita', () => {
    expect(shortcutForKey({ key: 'w', control: true }, buildShortcutTable({ 'new-tab': 'Ctrl+W' }), false)).toBe('new-tab')
    expect(effectiveCombos('close-tab', { 'close-tab': '' })).toEqual([])
  })
  it('las del navegador no se roban fuera de él', () => {
    const table = buildShortcutTable()
    expect(shortcutForKey({ key: 'd', control: true }, table, false)).toBeNull()
    expect(shortcutForKey({ key: 'd', control: true }, table, true)).toBe('bookmark')
  })
  it('avisa de los choques', () => {
    expect(conflictWith('Ctrl+W', 'new-tab')).toBe('close-tab')
    expect(conflictWith('Ctrl+W', 'new-tab', { 'close-tab': '' })).toBeNull()
  })
  it('descarta lo desconocido, lo repetido y lo reservado', () => {
    expect(sanitizeShortcuts({ 'new-tab': 'Ctrl+M', find: 'Ctrl+M', reload: 'Ctrl+C', 'service-1': 'Ctrl+1', otra: 'Ctrl+J', print: '' })).toEqual({ 'new-tab': 'Ctrl+M', print: '' })
    expect(sanitizeShortcuts(null)).toEqual({})
  })
})

describe('grupos de la barra lateral', () => {
  const s = (instanceId: string, order: number, group?: string): ServiceInstance => ({ instanceId, catalogId: instanceId, notificationsEnabled: true, order, group })
  const list = [s('c', 2, 'Chats'), s('a', 0, 'Chats'), s('b', 1), s('d', 3, 'Otros')]
  it('junta cada grupo donde está su primera red', () => {
    expect(sidebarBlocks(list).map((b) => [b.group, b.members.map((m) => m.instanceId)])).toEqual([
      ['Chats', ['a', 'c']],
      [null, ['b']],
      ['Otros', ['d']]
    ])
    expect(displayOrder(list).map((m) => m.instanceId)).toEqual(['a', 'c', 'b', 'd'])
    expect(groupNames(list)).toEqual(['Chats', 'Otros'])
  })
})

describe('copias automáticas', () => {
  const day = new Date(2026, 11, 9, 23, 30)
  it('una por día', () => {
    expect(backupFileName(day)).toBe('socialite-backup-2026-12-09.json')
    expect(backupDue([], day)).toBe(true)
    expect(backupDue(['socialite-backup-2026-12-09.json'], day)).toBe(false)
  })
  it('borra solo las nuestras más antiguas', () => {
    const names = ['socialite-backup-2026-12-01.json', 'socialite-backup-2026-12-03.json', 'socialite-backup-2026-12-02.json', 'mis-notas.json']
    expect(backupsToDelete(names, 2)).toEqual(['socialite-backup-2026-12-01.json'])
    expect(backupsToDelete(names, 7)).toEqual([])
  })
})
