import { expect, it } from 'vitest'
import { emptyDataset, type Dataset } from '../domain/types'
import { buildExample } from '../domain/examples'
import { dropRows, mergeRows, orphanFiles } from './repo'
import { fromRow, TABLES, toRow } from './rows'

const data = buildExample('2026-12-15')

it('every field has a column, and turns back into the same record', () => {
  for (const [table, { columns }] of Object.entries(TABLES)) {
    const row = data[table as keyof Dataset][0]!
    expect(Object.keys(toRow(row)).sort(), table).toEqual(columns.split(',').sort())
    expect(fromRow(toRow(row))).toEqual(row)
  }
})

it('replaces by id, adds new rows and keeps the rest', () => {
  const c = data.clients[0]!
  const next = mergeRows(data, 'clients', [{ ...c, name: 'New name' }, { ...c, id: 'extra' }])
  expect(next.clients).toHaveLength(data.clients.length + 1)
  expect(next.clients[0]!.name).toBe('New name')
  expect(mergeRows(next, 'clients', [{ ...c, id: 'extra' }]).clients).toHaveLength(data.clients.length + 1)
  expect(next.txs).toBe(data.txs)
})

it('keeps one reconciliation per client and quarter', () => {
  const r = data.reconciliations[0]!
  const next = mergeRows(data, 'reconciliations', [{ ...r, id: 'new', opening: 1 }])
  expect(next.reconciliations.filter((x) => x.clientId === r.clientId && x.quarter === r.quarter)).toEqual([{ ...r, id: 'new', opening: 1 }])
})

it('takes everything of a deleted client along', () => {
  const id = data.clients[3]!.id
  const next = dropRows(data, 'clients', [id])
  for (const t of ['docs', 'txs', 'returns', 'reconciliations', 'reminders'] as const) expect(next[t].some((r) => r.clientId === id)).toBe(false)
  expect(next.clients).toHaveLength(49)
})

it('only removes files nothing else uses', () => {
  const doc = { ...data.docs[0]!, filePath: 'u/1.jpg' }
  const tx = { ...data.txs[0]!, filePath: 'u/1.jpg' }
  const all = { ...emptyDataset(), docs: [doc], txs: [tx] }
  expect(orphanFiles(all, dropRows(all, 'docs', [doc.id]))).toEqual([])
  expect(orphanFiles(all, emptyDataset())).toEqual(['u/1.jpg'])
})
