import { parseDate, type IsoDate } from '../lib/dates'
import { parseMoney, type Cents } from '../lib/money'
import type { Tx } from './types'

export interface BankColumns {
  /** Index of the heading row, or -1 when the file has none. */
  header: number
  date: number
  description: number
  /** One signed column, or -1 when money in and out are in separate columns. */
  amount: number
  moneyOut: number
  moneyIn: number
}
export interface BankLine { line: number; date: IsoDate; description: string; amount: Cents; duplicate: boolean }
export interface BankProblem { line: number; text: string; reason: string }

const find = (row: string[], re: RegExp, not?: RegExp) => row.findIndex((c) => re.test(c) && !not?.test(c))

/** Finds the columns by their headings, then by their contents. Null when a person has to choose. */
export function detectColumns(rows: string[][]): BankColumns | null {
  for (let i = 0; i < Math.min(rows.length, 30); i++) {
    const row = rows[i]!
    const date = find(row, /\bdate\b/i)
    const amount = find(row, /amount|value\b/i, /date|balance|vat|fee/i)
    const moneyOut = find(row, /debit|money out|withdrawal|paid out/i, /credit/i)
    const moneyIn = find(row, /credit|money in|deposit|paid in/i, /debit/i)
    const description = find(row, /description|details|narrative|narration|particulars|transaction(?! (date|type|id))|reference|memo|payee/i, /date|amount|number|balance/i)
    if (date < 0 || description < 0) continue
    if (moneyOut >= 0 && moneyIn >= 0) return { header: i, date, description, amount: -1, moneyOut, moneyIn }
    if (amount >= 0) return { header: i, date, description, amount, moneyOut: -1, moneyIn: -1 }
  }
  return null
}

const field = (row: string[], i: number) => (i >= 0 ? row[i] ?? '' : '')

export function readBank(rows: string[][], c: BankColumns, existing: Pick<Tx, 'date' | 'description' | 'type' | 'amount'>[]): { lines: BankLine[]; problems: BankProblem[] } {
  const key = (date: string, amount: Cents, description: string) => `${date}|${amount}|${description.toLowerCase().replace(/\s+/g, ' ')}`
  // Two real purchases can look the same, so each saved one only cancels out one line of the file.
  const saved = new Map<string, number>()
  for (const t of existing) {
    const k = key(t.date, t.type === 'income' ? t.amount : -t.amount, t.description)
    saved.set(k, (saved.get(k) ?? 0) + 1)
  }
  const lines: BankLine[] = []
  const problems: BankProblem[] = []
  rows.forEach((row, i) => {
    if (i <= c.header) return
    const line = i + 1
    const skip = (reason: string) => { problems.push({ line, text: row.filter(Boolean).join(' | ').slice(0, 120), reason }) }
    const date = parseDate(field(row, c.date))
    if (!date) return skip('No date we can read')
    const description = field(row, c.description).slice(0, 500) || 'No description'
    let amount: Cents | null
    if (c.amount >= 0) amount = parseMoney(field(row, c.amount))
    else {
      const out = field(row, c.moneyOut)
      const into = field(row, c.moneyIn)
      const o = out ? parseMoney(out) : 0
      const n = into ? parseMoney(into) : 0
      amount = o === null || n === null || (!out && !into) ? null : Math.abs(n) - Math.abs(o)
    }
    if (amount === null) return skip('No amount we can read')
    if (amount === 0) return skip('The amount is zero')
    const k = key(date, amount, description)
    const left = saved.get(k) ?? 0
    if (left) saved.set(k, left - 1)
    lines.push({ line, date, description, amount, duplicate: left > 0 })
  })
  return { lines, problems }
}

/** The three columns QuickBooks Online reads: day first, plain numbers, money out as a minus. */
export function quickBooksRows(txs: Pick<Tx, 'date' | 'description' | 'type' | 'amount' | 'category'>[]): (string | number)[][] {
  const rows = [...txs].sort((a, b) => a.date.localeCompare(b.date)).map((t) => {
    const [y, m, d] = t.date.split('-')
    const signed = t.type === 'income' ? t.amount : -t.amount
    return [`${d}/${m}/${y}`, t.category ? `${t.description} (${t.category})` : t.description, (signed / 100).toFixed(2)]
  })
  return [['Date', 'Description', 'Amount'], ...rows]
}
