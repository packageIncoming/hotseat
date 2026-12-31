import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { openStore } from '../src/report/store.ts'
import type { Report } from '../src/report/types.ts'
import { surpriseOrder } from '../src/session/surprise.ts'

test('a surprise starts with what they never had, and only repeats last time when nothing else is left', () => {
  for (let i = 0; i < 50; i++) {
    const order = surpriseOrder(['last', 'new', 'older', 'newer'], ['last', 'older', 'last'])
    expect(order.slice(0, 2).sort()).toEqual(['new', 'newer'])
    expect(order.slice(2)).toEqual(['older', 'last'])
  }
  expect(surpriseOrder(['last'], ['last'])).toEqual(['last'])
})

test('the list of sessions does not say which pack it was until there is a report', () => {
  const dir = mkdtempSync(join(tmpdir(), 'hotseat-'))
  try {
    const store = openStore(dir)
    const id = store.create()
    store.append(id, { at: 0, type: 'started', packId: 'order-book', packHash: '', personaId: 'direct', date: '2026-12-30T10:00:00Z' })
    store.append(id, { at: 1, type: 'ended', why: 'stopped' })
    expect(store.list()).toHaveLength(1)
    expect(JSON.stringify(store.list())).not.toContain('order-book')

    const nothing = { areas: [], stages: [], bugs: [], neverAsked: [], fix: '', summary: '' }
    const report: Report = { packTitle: 'Order book', personaName: 'Direct', date: '2026-12-30T10:00:00Z', minutes: 1, why: 'stopped', score: 5, ...nothing }
    store.saveReport(id, report)
    expect(store.list()[0]!.packTitle).toBe('Order book')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
