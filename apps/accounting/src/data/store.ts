import { create } from 'zustand'
import { todayZA, type IsoDate } from '../lib/dates'
import { buildExample } from '../domain/examples'
import { withStatus } from '../domain/returns'
import { defaultSettings, emptyDataset, type Dataset, type Doc, type Profile } from '../domain/types'
import { explainError, Plain } from './errors'
import { BATCH, dropRows, memoryRepo, mergeRows, orphanFiles, type Repo, type Row, type Table } from './repo'
import { loadProfile, saveProfile, supabase, supabaseRepo } from './supabase'

export interface Toast { id: number; text: string; bad: boolean }
export interface Pending { category: string; confidence: number; source: 'ai' | 'rule' }

interface State {
  phase: 'starting' | 'signedOut' | 'loading' | 'ready' | 'failed'
  /** True when nobody is signed in and the example practice is open. */
  guest: boolean
  profile: Profile | null
  data: Dataset
  today: IsoDate
  loadedAt: number
  problem: string
  toasts: Toast[]
  /** Category suggestions the accountant still has to accept or change. */
  pending: Record<string, Pending>
}

const guestProfile: Profile = {
  id: 'guest', fullName: 'Adeel Shah', role: 'Chartered accountant', firm: 'Example practice', email: '', isOwner: false, showExamples: true, settings: defaultSettings,
}

const blank: State = { phase: 'starting', guest: false, profile: null, data: emptyDataset(), today: todayZA(), loadedAt: 0, problem: '', toasts: [], pending: {} }

export const useApp = create<State>(() => blank)
const set = useApp.setState
const get = useApp.getState

let repo: Repo = memoryRepo()
let toastId = 0
/** Goes up on every sign-in or sign-out, so an answer that arrives late cannot fill the wrong account. */
let visit = 0

export function toast(text: string, bad = false) {
  const id = ++toastId
  set((s) => ({ toasts: [...s.toasts.slice(-2), { id, text, bad }] }))
  setTimeout(() => dismissToast(id), bad ? 9000 : 4500)
}
export const dismissToast = (id: number) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }))

export const isExample = (s: State) => s.guest || !!s.profile?.showExamples

export async function start() {
  supabase.auth.onAuthStateChange((event) => {
    if (event === 'SIGNED_OUT' && !get().guest && get().phase !== 'signedOut') { visit++; set({ ...blank, phase: 'signedOut' }) }
  })
  const { data } = await supabase.auth.getSession().catch(() => ({ data: { session: null } }))
  if (data.session) await openAccount(data.session.user.id, data.session.user.email ?? '')
  else set({ phase: 'signedOut' })
}

export async function openAccount(id: string, email: string) {
  const mine = ++visit
  set({ ...blank, phase: 'loading' })
  try {
    const profile = await loadProfile(id, email)
    if (mine !== visit) return
    if (!profile) {
      await supabase.auth.signOut({ scope: 'local' })
      set({ ...blank, phase: 'signedOut', problem: 'This login has no access. Ask for an invite code.' })
      return
    }
    await fill(profile, mine)
  } catch (e) {
    if (mine === visit) set({ phase: 'failed', problem: explainError(e) })
  }
}

async function fill(profile: Profile, mine: number) {
  const next = profile.showExamples ? memoryRepo(() => buildExample(todayZA())) : supabaseRepo(profile.id)
  const data = await next.load()
  if (mine !== visit) return
  repo = next
  set({ phase: 'ready', profile, data, today: todayZA(), loadedAt: Date.now(), pending: {} })
}

export function openGuest() {
  visit++
  repo = memoryRepo()
  set({ ...blank, phase: 'ready', guest: true, profile: guestProfile, data: buildExample(todayZA()), today: todayZA(), loadedAt: Date.now() })
}

export async function signOut() {
  const { guest } = get()
  visit++
  if (!guest) await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined)
  set({ ...blank, phase: 'signedOut' })
}

/** Picks up changes made on another device, and a new day. */
export async function refresh() {
  const s = get()
  if (s.phase !== 'ready' || !s.profile) return
  if (isExample(s)) {
    if (s.today !== todayZA()) set({ today: todayZA() })
    return
  }
  const mine = visit
  const before = s.data
  const data = await repo.load()
  // Skip it if something was saved while this was loading.
  if (mine === visit && get().data === before) set({ data, today: todayZA(), loadedAt: Date.now() })
}

export async function updateProfile(patch: Partial<Pick<Profile, 'fullName' | 'role' | 'firm' | 'settings'>>) {
  const { guest, profile } = get()
  if (!profile) return
  if (!guest) await saveProfile(profile.id, patch)
  set((s) => ({ profile: s.profile && { ...s.profile, ...patch } }))
}

export async function setExamples(on: boolean) {
  const { profile, guest } = get()
  if (!profile || guest) return
  await saveProfile(profile.id, { showExamples: on })
  await fill({ ...profile, showExamples: on }, visit)
}

export async function save<T extends Table>(table: T, rows: Row<T>[]) {
  if (!rows.length) return
  const mine = visit
  try {
    await repo.save(table, rows)
  } catch (e) {
    if (rows.length <= BATCH) throw e
    // Part of a long list may be in already. Every row keeps its id, so sending it all again is safe.
    refresh().catch(() => undefined)
    throw new Plain('The connection dropped partway. Press the button again to finish. Nothing will be saved twice.')
  }
  if (mine === visit) set((s) => ({ data: mergeRows(s.data, table, rows) }))
}

export async function remove(table: Table, ids: string[]) {
  const mine = visit
  const before = get().data
  await repo.remove(table, ids)
  if (mine !== visit) return
  const files = orphanFiles(before, dropRows(before, table, ids))
  set((s) => ({ data: dropRows(s.data, table, ids) }))
  // The record is gone either way. A file that will not delete is only left-over storage.
  if (files.length) await repo.removeFiles(files).catch(() => undefined)
}

export const uploadFile = (file: Blob, extension: string) => repo.uploadFile(file, extension)

export function openFile(path: string) {
  // The tab has to open during the click, or phones block it.
  const tab = window.open('', '_blank')
  if (tab) tab.opener = null
  repo.fileUrl(path).then((url) => { if (tab) tab.location.href = url; else window.location.href = url }, () => { tab?.close(); toast('That file could not be opened.', true) })
}

/** Marks documents as in. When a client owes nothing more, their waiting returns move on. */
export async function receiveDocs(docs: Doc[], filePath?: string) {
  const { today } = get()
  await save('docs', docs.map((d) => ({ ...d, receivedOn: today, filePath: filePath ?? d.filePath })))
  const { data } = get()
  const clients = new Set(docs.map((d) => d.clientId))
  for (const d of data.docs) if (!d.receivedOn) clients.delete(d.clientId)
  const moved = data.returns.filter((r) => clients.has(r.clientId) && r.status === 'missing_docs').map((r) => withStatus(r, 'in_progress', today))
  // The documents are in either way. The accountant can still move a return by hand.
  return save('returns', moved).then(() => moved.length, () => 0)
}

export const setPending = (add: Record<string, Pending>, drop: string[] = []) =>
  set((s) => {
    const pending = { ...s.pending, ...add }
    for (const id of drop) delete pending[id]
    return { pending }
  })
