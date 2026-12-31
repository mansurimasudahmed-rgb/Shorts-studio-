import { addDays, addMonths, daysInMonth, iso, lastWeekday, monthEnd, monthShort, type IsoDate } from '../lib/dates'
import type { Client, ReturnStatus, ReturnType, TaxReturn } from './types'

export const STATUS_ORDER: ReturnStatus[] = ['missing_docs', 'in_progress', 'ready', 'filed']

export function withStatus(r: TaxReturn, status: ReturnStatus, today: IsoDate): TaxReturn {
  const done = status === 'ready' || status === 'filed'
  return { ...r, status, readyOn: done ? r.readyOn ?? today : null, filedOn: status === 'filed' ? r.filedOn ?? today : null }
}

/** Returns are kept by month ("2026-11"), by payment ("2027-P1") or by year ("2026"). */
export const periodStyle = (type: ReturnType): 'month' | 'payment' | 'year' => (type === 'VAT201' || type === 'EMP201' ? 'month' : type === 'IRP6' ? 'payment' : 'year')

export function periodLabel(period: string): string {
  if (/^\d{4}-\d{2}$/.test(period)) return `${monthShort(period)} ${period.slice(0, 4)}`
  const p = period.match(/^(\d{4})-P([12])$/)
  return p ? `${p[1]} ${p[2] === '1' ? 'first' : 'second'} payment` : period
}

/** The financial year that ends in the given calendar year. */
export function financialYear(yearEnd: number, year: number): { from: IsoDate; to: IsoDate } {
  const to = iso(year, yearEnd, daysInMonth(year, yearEnd))
  return { from: addDays(monthEnd(addMonths(`${to.slice(0, 7)}-01`, -12)), 1), to }
}

/** SARS's rates for a tax year cover financial years ending from 1 April before it to 31 March in it. */
export const endsInYear = (yearEnd: number, taxYear: number) => (yearEnd <= 3 ? taxYear : taxYear - 1)

const weekdayBefore = (date: IsoDate) => {
  let d = date
  while ([0, 6].includes(new Date(`${d}T00:00:00Z`).getUTCDay())) d = addDays(d, -1)
  return d
}

/** SARS's usual date, or null where SARS announces it each year. Public holidays are not included. */
export function usualDueDate(type: ReturnType, period: string, client: Pick<Client, 'yearEnd'> | undefined): IsoDate | null {
  const yearEnd = client?.yearEnd ?? 2
  if (periodStyle(type) === 'month') {
    if (!/^\d{4}-\d{2}$/.test(period)) return null
    const next = addMonths(`${period}-01`, 1)
    return type === 'VAT201' ? lastWeekday(next) : weekdayBefore(`${next.slice(0, 7)}-07`)
  }
  const year = Number(period.slice(0, 4))
  if (!year) return null
  const { to } = financialYear(yearEnd, year)
  const monthOfEnd = `${to.slice(0, 7)}-01`
  if (type === 'IRP6') return weekdayBefore(period.endsWith('P1') ? monthEnd(addMonths(monthOfEnd, -6)) : to)
  if (type === 'ITR14') return weekdayBefore(monthEnd(addMonths(monthOfEnd, 12)))
  return null
}
