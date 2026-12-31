import { mulDiv, type Cents } from '../lib/money'
import { quarterRange, type IsoDate } from '../lib/dates'
import { vat201, vatInside, type Vat201 } from '../tax/engine'
import { categoryInfo } from './categories'
import type { Client, Dataset, Tx } from './types'

export interface ReconcileView {
  opening: Cents
  moneyIn: Cents
  moneyOut: Cents
  closing: Cents
  statement: Cents | null
  difference: Cents | null
  done: boolean
}

/** Books agree with the bank only when the difference is exactly zero. */
export function reconcile(data: Dataset, clientId: string, quarter: string, draft?: { opening: Cents; statement: Cents | null }): ReconcileView {
  const { from, to } = quarterRange(quarter)
  let moneyIn = 0
  let moneyOut = 0
  for (const t of data.txs) {
    if (t.clientId !== clientId || t.date < from || t.date > to) continue
    if (t.type === 'income') moneyIn += t.amount
    else moneyOut += t.amount
  }
  const saved = data.reconciliations.find((r) => r.clientId === clientId && r.quarter === quarter)
  const opening = draft ? draft.opening : saved?.opening ?? 0
  const statement = draft ? draft.statement : saved?.statement ?? null
  const closing = opening + moneyIn - moneyOut
  const difference = statement === null ? null : statement - closing
  return { opening, moneyIn, moneyOut, closing, statement, difference, done: !!saved && !draft && difference === 0 }
}

/** Same answer as calling reconcile() for each client, in one pass over the transactions. */
export function reconciledClients(data: Dataset, quarter: string): Set<string> {
  const { from, to } = quarterRange(quarter)
  const net = new Map<string, Cents>()
  for (const t of data.txs) {
    if (t.date < from || t.date > to) continue
    net.set(t.clientId, (net.get(t.clientId) ?? 0) + (t.type === 'income' ? t.amount : -t.amount))
  }
  const done = new Set<string>()
  for (const r of data.reconciliations) {
    if (r.quarter === quarter && r.opening + (net.get(r.clientId) ?? 0) === r.statement) done.add(r.clientId)
  }
  return done
}

export interface Profit { income: Cents; expenses: Cents; profit: Cents; uncategorized: number; count: number }

/** Profit for tax: VAT that goes to or comes from SARS is left out. */
export function profitFor(data: Dataset, clientId: string, from: IsoDate, to: IsoDate): Profit {
  const p: Profit = { income: 0, expenses: 0, profit: 0, uncategorized: 0, count: 0 }
  for (const t of data.txs) {
    if (t.clientId !== clientId || t.date < from || t.date > to) continue
    p.count++
    if (!t.category) p.uncategorized++
    const info = categoryInfo(t.category)
    if (info && !info.affectsProfit) continue
    if (t.type === 'income') p.income += t.amount - t.vat
    else p.expenses += t.amount - t.vat
  }
  p.profit = p.income - p.expenses
  return p
}

export function vatFor(data: Dataset, clientId: string, from: IsoDate, to: IsoDate): Vat201 {
  return vat201(data.txs
    .filter((t) => t.clientId === clientId && t.date >= from && t.date <= to)
    .map((t) => ({ type: t.type, amount: t.amount, vat: t.vat, treatment: t.treatment, capital: !!categoryInfo(t.category)?.capital })))
}

/** The usual VAT for an item. Clients that are not registered never have VAT. */
export function defaultVat(client: Pick<Client, 'vatRegistered'> | undefined, category: string | null, amount: Cents, rate: number): Pick<Tx, 'vat' | 'treatment'> {
  if (!client?.vatRegistered) return { vat: 0, treatment: 'none' }
  const treatment = categoryInfo(category)?.vat ?? 'none'
  return { treatment, vat: treatment === 'standard' ? vatInside(amount, rate) : 0 }
}

// ---------------------------------------------------------------- Receipts

export interface ReceiptItem { label: string; amount: Cents }

export interface Receipt {
  supplier: string
  vatNumber: string
  date: IsoDate | null
  total: Cents | null
  vat: Cents
  items: ReceiptItem[]
}

export interface Issue { level: 'stop' | 'check'; text: string }

export function checkReceipt(r: Receipt, today: IsoDate, vatRate: number, money: (c: Cents) => string): Issue[] {
  const issues: Issue[] = []
  if (!r.supplier.trim()) issues.push({ level: 'stop', text: 'Add the shop name.' })
  if (!r.date) issues.push({ level: 'stop', text: 'Add the date.' })
  else if (r.date > today) issues.push({ level: 'check', text: 'The date is in the future.' })
  else if (Number(today.slice(0, 4)) - Number(r.date.slice(0, 4)) > 5) issues.push({ level: 'check', text: 'The date is more than five years ago.' })
  if (r.total === null || r.total === 0) {
    issues.push({ level: 'stop', text: 'Add the total.' })
    return issues
  }
  if (r.items.length) {
    const items = r.items.reduce((t, i) => t + i.amount, 0)
    if (items !== r.total && items + r.vat !== r.total) {
      issues.push({ level: 'check', text: `The items add up to ${money(items)}, but the total says ${money(r.total)}. The difference is ${money(Math.abs(r.total - items))}.` })
    }
  }
  if (r.vat < 0 && r.total > 0) issues.push({ level: 'stop', text: 'VAT cannot be negative.' })
  // Two cents of slack, because tills round each line.
  else if (Math.abs(r.vat) > Math.abs(vatInside(r.total, vatRate)) + 2) {
    issues.push({ level: 'check', text: `VAT of ${money(r.vat)} is more than ${vatRate / 100}% of the total allows (${money(vatInside(r.total, vatRate))}).` })
  }
  if (r.vat > 0 && !/^4\d{9}$/.test(r.vatNumber.replace(/\s/g, ''))) {
    issues.push({ level: 'check', text: 'No valid supplier VAT number. SARS needs one before VAT can be claimed.' })
  }
  return issues
}

export function findDuplicate(data: Dataset, t: Pick<Tx, 'clientId' | 'date' | 'amount' | 'type'>, ignoreId?: string): Tx | undefined {
  return data.txs.find((x) => x.id !== ignoreId && x.clientId === t.clientId && x.date === t.date && x.amount === t.amount && x.type === t.type)
}

export const share = (part: number, whole: number) => (whole > 0 ? mulDiv(part, 10_000, whole) : 0)
