import { emptyDataset, type Dataset } from '../domain/types'

/** Rows sent in one request. */
export const BATCH = 500

export type Table = keyof Dataset
export type Row<T extends Table> = Dataset[T][number]

/** Where records live. The example practice keeps them in memory, a real login keeps them online. */
export interface Repo {
  load(): Promise<Dataset>
  /** Adds or replaces by id, so sending the same rows twice is harmless. */
  save<T extends Table>(table: T, rows: Row<T>[]): Promise<void>
  remove(table: Table, ids: string[]): Promise<void>
  uploadFile(file: Blob, extension: string): Promise<string>
  fileUrl(path: string): Promise<string>
  removeFiles(paths: string[]): Promise<void>
}

export function memoryRepo(start: () => Dataset = emptyDataset): Repo {
  const files = new Map<string, string>()
  return {
    load: async () => start(),
    save: async () => {},
    remove: async () => {},
    uploadFile: async (file, extension) => {
      const path = `example/${crypto.randomUUID()}.${extension}`
      files.set(path, URL.createObjectURL(file))
      return path
    },
    fileUrl: async (path) => files.get(path) ?? Promise.reject(new Error('missing')),
    removeFiles: async (paths) => { for (const p of paths) { URL.revokeObjectURL(files.get(p) ?? ''); files.delete(p) } },
  }
}

/** What the screens hold after a save, without loading everything again. */
export function mergeRows<T extends Table>(data: Dataset, table: T, rows: Row<T>[]): Dataset {
  const incoming = new Map(rows.map((r) => [r.id, r]))
  const list = data[table] as Row<T>[]
  // A client has one reconciliation per quarter, whatever its id.
  const slot = (r: Row<T>) => (table === 'reconciliations' ? `${(r as Row<'reconciliations'>).clientId}|${(r as Row<'reconciliations'>).quarter}` : r.id)
  const taken = new Set(rows.map(slot))
  const kept = list.map((r) => incoming.get(r.id) ?? r).filter((r) => incoming.has(r.id) || !taken.has(slot(r)))
  const known = new Set(list.map((r) => r.id))
  return { ...data, [table]: [...kept, ...rows.filter((r) => !known.has(r.id))] }
}

export function dropRows(data: Dataset, table: Table, ids: string[]): Dataset {
  const gone = new Set(ids)
  const next = { ...data, [table]: (data[table] as { id: string }[]).filter((r) => !gone.has(r.id)) } as Dataset
  if (table !== 'clients') return next
  const keep = <R extends { clientId: string }>(rows: R[]) => rows.filter((r) => !gone.has(r.clientId))
  return { ...next, docs: keep(next.docs), txs: keep(next.txs), returns: keep(next.returns), reconciliations: keep(next.reconciliations), reminders: keep(next.reminders) }
}

/** Files attached to rows that are about to go and to nothing else. */
export function orphanFiles(before: Dataset, after: Dataset): string[] {
  const paths = (d: Dataset) => new Set([...d.docs, ...d.txs].map((r) => r.filePath).filter((p): p is string => !!p))
  const kept = paths(after)
  return [...paths(before)].filter((p) => !kept.has(p))
}
