import { isDate, parseDate } from '../lib/dates'
import { moneyInput, parseMoney } from '../lib/money'
import { categoryInfo } from './categories'

/** What the AI says it read. Nothing here is trusted until it has been checked and confirmed by a person. */
export interface RawReceipt { supplier: string; vat_number: string; date: string; total: string; vat: string; items: { label: string; amount: string }[]; category: string; confidence: number }

export interface ReceiptForm { supplier: string; vatNumber: string; date: string; total: string; vat: string; items: { label: string; amount: string }[]; category: string; confidence: number | null }

export const emptyReceipt = (date: string): ReceiptForm => ({ supplier: '', vatNumber: '', date, total: '', vat: '', items: [], category: '', confidence: null })

/** Amounts and dates that are not clear become empty boxes, so a person fills them in. */
export function fromAi(r: RawReceipt): ReceiptForm {
  const money = (text: string) => { const c = parseMoney(text); return c === null ? '' : moneyInput(c) }
  const known = categoryInfo(r.category)?.type === 'expense'
  return {
    supplier: r.supplier.trim().slice(0, 200), vatNumber: r.vat_number.replace(/\D/g, '').slice(0, 20), date: isDate(r.date) ? r.date : parseDate(r.date) ?? '', total: money(r.total), vat: money(r.vat),
    items: r.items.slice(0, 100).map((i) => ({ label: i.label.trim().slice(0, 120), amount: money(i.amount) })).filter((i) => i.label || i.amount),
    category: known ? r.category : '', confidence: known ? r.confidence : null,
  }
}
