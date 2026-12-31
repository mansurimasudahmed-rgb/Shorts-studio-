import { addDays, addMonths, dateZA, daysBetween, monthOf, quarterOf, type IsoDate } from '../lib/dates'
import type { Cents } from '../lib/money'
import { reconciledClients, share } from './books'
import type { Client, Dataset, Doc, Settings, Tx } from './types'

export interface MonthCount { month: string; value: number }
export interface OwingClient {
  client: Client
  state: 'overdue' | 'missing' | 'reminded' | 'done'
  missing: number
  titles: string[]
  /** Days overdue, since asking, since the reminder, or since the last document came in. */
  days: number
}
export interface CategoryShare { name: string; amount: Cents; share: number }

export interface DashboardView {
  docsTotal: number
  /** Whole percent against the same days last month. Null when there is nothing to compare with. */
  docsChange: number | null
  aiCount: number
  aiShare: number
  returnsReady: number
  returnsByMonth: MonthCount[]
  hoursSaved: number
  hoursByMonth: MonthCount[]
  expenses: { month: string; rows: CategoryShare[]; total: Cents }
  reconciled: { done: number; of: number; share: number }
  chase: OwingClient[]
  toChase: number
  lastReceipt: Tx | null
}

/** The n months up to and including this one, oldest first. */
export function lastMonths(today: IsoDate, n: number): string[] {
  const first = `${monthOf(today)}-01`
  return Array.from({ length: n }, (_, i) => monthOf(addMonths(first, i - n + 1)))
}

export function docsByMonth(data: Dataset, months: string[]): MonthCount[] {
  const count = new Map(months.map((m) => [m, 0]))
  for (const d of data.docs) {
    if (!d.receivedOn) continue
    const m = monthOf(d.receivedOn)
    if (count.has(m)) count.set(m, count.get(m)! + 1)
  }
  return months.map((month) => ({ month, value: count.get(month)! }))
}

export function docYears(data: Dataset, today: IsoDate): number[] {
  const years = new Set([Number(today.slice(0, 4))])
  for (const d of data.docs) if (d.receivedOn) years.add(Number(d.receivedOn.slice(0, 4)))
  return [...years].sort((a, b) => b - a)
}

export function chaseList(data: Dataset, today: IsoDate): OwingClient[] {
  const lastReminder = new Map<string, IsoDate>()
  for (const r of data.reminders) {
    const on = dateZA(new Date(r.sentAt))
    if (on > (lastReminder.get(r.clientId) ?? '')) lastReminder.set(r.clientId, on)
  }
  const docs = new Map<string, Doc[]>()
  for (const d of data.docs) {
    const own = docs.get(d.clientId)
    if (own) own.push(d)
    else docs.set(d.clientId, [d])
  }
  const list: OwingClient[] = []
  for (const client of data.clients) {
    if (client.archived) continue
    const own = docs.get(client.id) ?? []
    const open = own.filter((d) => !d.receivedOn)
    if (!open.length) {
      const last = own.reduce((m, d) => (d.receivedOn! > m ? d.receivedOn! : m), '')
      if (last && daysBetween(last, today) <= 30) list.push({ client, state: 'done', missing: 0, titles: [], days: Math.max(0, daysBetween(last, today)) })
      continue
    }
    const titles = open.map((d) => d.title)
    const due = open.reduce<string | null>((m, d) => (d.dueOn && (!m || d.dueOn < m) ? d.dueOn : m), null)
    const asked = open.reduce((m, d) => (d.requestedOn > m ? d.requestedOn : m), '')
    const reminded = lastReminder.get(client.id)
    if (due && due < today) list.push({ client, state: 'overdue', missing: open.length, titles, days: daysBetween(due, today) })
    else if (reminded && reminded >= asked) list.push({ client, state: 'reminded', missing: open.length, titles, days: Math.max(0, daysBetween(reminded, today)) })
    else list.push({ client, state: 'missing', missing: open.length, titles, days: Math.max(0, daysBetween(asked, today)) })
  }
  const order = { overdue: 0, missing: 1, reminded: 2, done: 3 }
  return list.sort((a, b) => order[a.state] - order[b.state] || b.days - a.days || a.client.name.localeCompare(b.client.name))
}

export function dashboard(data: Dataset, settings: Settings, today: IsoDate): DashboardView {
  const year = lastMonths(today, 12)
  const yearFrom = `${year[0]}-01`

  const docs = docsByMonth(data, year)
  const day = today.slice(8)
  const thisMonth = monthOf(today)
  const lastMonth = year[10]!
  let now = 0
  let before = 0
  for (const d of data.docs) {
    if (!d.receivedOn || d.receivedOn.slice(8) > day) continue
    const m = monthOf(d.receivedOn)
    if (m === thisMonth) now++
    else if (m === lastMonth) before++
  }

  const minutes = new Map(year.map((m) => [m, 0]))
  const addMinutes = (on: IsoDate, n: number) => { const m = monthOf(on); if (minutes.has(m)) minutes.set(m, minutes.get(m)! + n) }
  let aiCount = 0
  let recent = 0
  let lastReceipt: Tx | null = null
  let expenseMonth = ''
  for (const t of data.txs) {
    const on = dateZA(new Date(t.createdAt))
    if (on >= yearFrom && on <= today) {
      recent++
      if (t.categorySource === 'ai') { aiCount++; addMinutes(on, settings.minutesPerCategory) }
      if (t.source === 'receipt') addMinutes(on, settings.minutesPerReceipt)
    }
    if (t.source === 'receipt' && (!lastReceipt || t.createdAt > lastReceipt.createdAt)) lastReceipt = t
    if (t.type === 'expense' && t.date <= today && monthOf(t.date) > expenseMonth) expenseMonth = monthOf(t.date)
  }
  for (const r of data.reminders) addMinutes(dateZA(new Date(r.sentAt)), settings.minutesPerReminder)

  let running = 0
  const hoursByMonth = year.map((month) => ({ month, value: (running += minutes.get(month)!) / 60 }))

  const months7 = year.slice(-7)
  const readyByMonth = new Map(months7.map((m) => [m, 0]))
  let returnsReady = 0
  for (const r of data.returns) {
    if (r.status === 'ready') returnsReady++
    if (r.readyOn && readyByMonth.has(monthOf(r.readyOn))) readyByMonth.set(monthOf(r.readyOn), readyByMonth.get(monthOf(r.readyOn))! + 1)
  }

  const active = data.clients.filter((c) => !c.archived)
  const doneSet = reconciledClients(data, quarterOf(today))
  const done = active.filter((c) => doneSet.has(c.id)).length
  const chase = chaseList(data, today)

  return {
    docsTotal: docs.reduce((t, d) => t + d.value, 0),
    docsChange: before > 0 ? Math.round(((now - before) / before) * 100) : null,
    aiCount,
    aiShare: share(aiCount, recent),
    returnsReady,
    returnsByMonth: months7.map((month) => ({ month, value: readyByMonth.get(month)! })),
    hoursSaved: running / 60,
    hoursByMonth,
    expenses: expensesByCategory(data, expenseMonth || thisMonth),
    reconciled: { done, of: active.length, share: share(done, active.length) },
    chase,
    toChase: chase.filter((c) => c.state !== 'done').length,
    lastReceipt,
  }
}

/** The four largest categories, with the rest folded into one row so the shares cover everything. */
export function expensesByCategory(data: Dataset, month: string): DashboardView['expenses'] {
  const totals = new Map<string, Cents>()
  let total = 0
  for (const t of data.txs) {
    if (t.type !== 'expense' || monthOf(t.date) !== month) continue
    const net = t.amount - t.vat
    totals.set(t.category ?? 'Not categorized', (totals.get(t.category ?? 'Not categorized') ?? 0) + net)
    total += net
  }
  const sorted = [...totals].filter(([, a]) => a > 0).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  const rows = sorted.slice(0, 4).map(([name, amount]) => ({ name, amount, share: share(amount, total) }))
  const rest = total - rows.reduce((t, r) => t + r.amount, 0)
  if (sorted.length > 4 && rest > 0) rows.push({ name: 'Everything else', amount: rest, share: share(rest, total) })
  return { month, rows, total }
}

export interface Notice { id: string; text: string; detail: string; to: string; level: 'late' | 'soon' | 'info' }

export function notices(data: Dataset, today: IsoDate): Notice[] {
  const names = new Map(data.clients.map((c) => [c.id, c]))
  const list: Notice[] = []
  for (const r of attention(data, today)) {
    const days = daysBetween(today, r.dueOn)
    list.push({
      id: `return-${r.id}-${r.status}`, level: days < 0 ? 'late' : 'soon', to: '/returns',
      text: `${names.get(r.clientId)?.name ?? 'Client'}: ${r.type} ${r.period}`,
      detail: days < 0 ? `Due ${-days} ${-days === 1 ? 'day' : 'days'} ago` : days === 0 ? 'Due today' : `Due in ${days} ${days === 1 ? 'day' : 'days'}`,
    })
  }
  const open = data.txs.filter((t) => !t.category && !names.get(t.clientId)?.archived).length
  if (open) list.push({ id: `uncategorized-${open}`, level: 'info', to: '/categorizer', text: `${open} ${open === 1 ? 'transaction needs' : 'transactions need'} a category`, detail: 'Sort them with the AI Categorizer' })
  const late = chaseList(data, today).filter((c) => c.state === 'overdue')
  if (late.length) list.push({ id: `chase-${late.map((c) => c.client.id).join()}`, level: 'late', to: '/reminders', text: `${late.length} ${late.length === 1 ? 'client is' : 'clients are'} late with documents`, detail: late.slice(0, 3).map((c) => c.client.name).join(', ') })
  return list
}

/** Returns that are late or due within 14 days and not filed. */
export function attention(data: Dataset, today: IsoDate) {
  const soon = addDays(today, 14)
  const archived = new Set(data.clients.filter((c) => c.archived).map((c) => c.id))
  return data.returns.filter((r) => r.status !== 'filed' && r.dueOn <= soon && !archived.has(r.clientId)).sort((a, b) => a.dueOn.localeCompare(b.dueOn))
}
