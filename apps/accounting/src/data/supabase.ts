import { createClient } from '@supabase/supabase-js'
import { SUPABASE_KEY, SUPABASE_URL } from '../config'
import { defaultSettings, type Dataset, type Profile } from '../domain/types'
import { Plain } from './errors'
import { BATCH, type Repo, type Row, type Table } from './repo'
import { fromRow, TABLES, toRow } from './rows'

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY)

const PAGE = 1000

/** Supabase sends at most 1,000 rows at a time, so this keeps asking until it has every row. */
async function loadAll<T extends Table>(table: T): Promise<Row<T>[]> {
  const { name, columns } = TABLES[table]
  const rows: Row<T>[] = []
  let last = ''
  for (;;) {
    let query = supabase.from(name).select(columns).order('id').limit(PAGE)
    if (last) query = query.gt('id', last)
    const { data, error } = await query
    if (error) throw error
    const page = data as unknown as { id: string }[]
    // An empty page is the only sure sign of the end: the server's own limit may be lower than ours.
    if (!page.length) return rows
    for (const r of page) rows.push(fromRow<Row<T>>(r))
    last = page.at(-1)!.id
  }
}

export function supabaseRepo(userId: string): Repo {
  return {
    async load(): Promise<Dataset> {
      const [clients, docs, txs, returns, reconciliations, reminders] = await Promise.all([
        loadAll('clients'), loadAll('docs'), loadAll('txs'), loadAll('returns'), loadAll('reconciliations'), loadAll('reminders'),
      ])
      return { clients, docs, txs, returns, reconciliations, reminders }
    },
    async save(table, rows) {
      const { name, conflict } = TABLES[table]
      for (let i = 0; i < rows.length; i += BATCH) {
        const { error } = await supabase.from(name).upsert(rows.slice(i, i + BATCH).map(toRow), { onConflict: conflict })
        if (error) throw error
      }
    },
    async remove(table, ids) {
      for (let i = 0; i < ids.length; i += 100) {
        const { error } = await supabase.from(TABLES[table].name).delete().in('id', ids.slice(i, i + 100))
        if (error) throw error
      }
    },
    async uploadFile(file, extension) {
      const path = `${userId}/${crypto.randomUUID()}.${extension}`
      const { error } = await supabase.storage.from('files').upload(path, file, { contentType: file.type })
      if (error) throw error
      return path
    },
    async fileUrl(path) {
      const { data, error } = await supabase.storage.from('files').createSignedUrl(path, 300)
      if (error) throw error
      return data.signedUrl
    },
    async removeFiles(paths) {
      for (let i = 0; i < paths.length; i += 100) {
        const { error } = await supabase.storage.from('files').remove(paths.slice(i, i + 100))
        if (error) throw error
      }
    },
  }
}

export async function loadProfile(id: string, email: string): Promise<Profile | null> {
  const { data, error } = await supabase.from('profiles').select('id,full_name,role,firm,is_owner,show_examples,settings').eq('id', id).maybeSingle()
  if (error) throw error
  if (!data) return null
  const p = fromRow<Omit<Profile, 'email'>>(data)
  return { ...p, email, settings: { ...defaultSettings, ...p.settings } }
}

export async function saveProfile(id: string, patch: Partial<Pick<Profile, 'fullName' | 'role' | 'firm' | 'showExamples' | 'settings'>>) {
  const { error } = await supabase.from('profiles').update(toRow(patch)).eq('id', id)
  if (error) throw error
}

/** Calls one of our server functions and turns its refusals into plain messages. */
export async function callFunction<T>(name: 'ai' | 'access', body: object): Promise<T> {
  const { data, error } = await supabase.functions.invoke(name, { body })
  if (!error) return data as T
  const response = (error as { context?: unknown }).context
  if (response instanceof Response) {
    const answer = await response.json().catch(() => null) as { message?: string } | null
    if (response.status === 401) throw new Plain('You have been signed out. Sign in again to carry on.')
    if (answer?.message && response.status !== 500) throw new Plain(answer.message)
  }
  throw error
}
