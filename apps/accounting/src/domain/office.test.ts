import { describe, expect, it } from 'vitest'
import { parseCsv } from '../lib/csv'
import { detectColumns, quickBooksRows, readBank } from './importBank'
import { endsInYear, financialYear, periodLabel, usualDueDate, withStatus } from './returns'
import type { TaxReturn } from './types'

const read = (csv: string, existing: Parameters<typeof readBank>[2] = []) => {
  const rows = parseCsv(csv)
  return readBank(rows, detectColumns(rows)!, existing)
}

describe('bank files', () => {
  it('reads one amount column below some account details', () => {
    const r = read('ACCOUNT,62000000000\nName,SHOP PTY\n\nDate,Amount,Balance,Description\n2026/12/01,-1234.50,900.00,ESKOM PREPAID\n2026/12/02,5000.00,5900.00,"INV 1044, Sky"\n')
    expect(r.lines).toMatchObject([{ date: '2026-12-01', amount: -123_450, description: 'ESKOM PREPAID' }, { date: '2026-12-02', amount: 500_000, description: 'INV 1044, Sky' }])
    expect(r.problems).toEqual([])
  })
  it('reads separate columns for money in and out, with semicolons and spaces', () => {
    const r = read('Transaction Date;Description;Debit;Credit;Balance\n05/12/2026;Rent;12 000,00;;1,00\n06/12/2026;Sale;;1 500,50;2,00\n07 Dec 2026;Fee;-45,00;;3,00')
    expect(r.lines.map((l) => [l.date, l.amount])).toEqual([['2026-12-05', -1_200_000], ['2026-12-06', 150_050], ['2026-12-07', -4_500]])
  })
  it('never drops a line without saying so', () => {
    const r = read('Date,Description,Amount\n01/12/2026,ok,-1.00\n12/31/2026,month first,-2.00\n02/12/2026,no amount,\n03/12/2026,odd,1.234\n04/12/2026,zero,0.00\nTotal,,55.00')
    expect(r.lines).toHaveLength(1)
    expect(r.problems.map((p) => [p.line, p.reason])).toEqual([[3, 'No date we can read'], [4, 'No amount we can read'], [5, 'No amount we can read'], [6, 'The amount is zero'], [7, 'No date we can read']])
  })
  it('spots lines already in the books, but keeps real repeats', () => {
    const r = read('Date,Description,Amount\n01/12/2026,Coffee,-30.00\n01/12/2026,COFFEE,-30.00\n', [{ date: '2026-12-01', description: 'Coffee', type: 'expense', amount: 3_000 }])
    expect(r.lines.map((l) => l.duplicate)).toEqual([true, false])
  })
  it('asks a person when it cannot find the columns', () => {
    expect(detectColumns(parseCsv('01/12/2026,Coffee,-30.00'))).toBeNull()
    expect(detectColumns([])).toBeNull()
    expect(readBank(parseCsv('01/12/2026,Coffee,-30.00'), { header: -1, date: 0, description: 1, amount: 2, moneyOut: -1, moneyIn: -1 }, []).lines).toHaveLength(1)
  })
  it('writes the file QuickBooks reads', () => {
    expect(quickBooksRows([{ date: '2026-12-02', description: 'Metro', type: 'expense', amount: 106_500, category: 'Office supplies' }, { date: '2026-12-01', description: 'Inv', type: 'income', amount: 5, category: null }]))
      .toEqual([['Date', 'Description', 'Amount'], ['01/12/2026', 'Inv', '0.05'], ['02/12/2026', 'Metro (Office supplies)', '-1065.00']])
  })
})

describe('returns', () => {
  const r: TaxReturn = { id: 'r', clientId: 'c', type: 'VAT201', period: '2026-11', dueOn: '2026-12-31', status: 'in_progress', amount: null, workings: null, readyOn: null, filedOn: null }
  it('remembers when each step happened', () => {
    const ready = withStatus(r, 'ready', '2026-12-10')
    expect(ready).toMatchObject({ readyOn: '2026-12-10', filedOn: null })
    expect(withStatus(ready, 'filed', '2026-12-12')).toMatchObject({ readyOn: '2026-12-10', filedOn: '2026-12-12' })
    expect(withStatus(ready, 'in_progress', '2026-12-12')).toMatchObject({ readyOn: null, filedOn: null })
  })
  it('works out the usual due dates', () => {
    expect(usualDueDate('VAT201', '2026-12', undefined)).toBe('2027-01-29')
    expect(usualDueDate('EMP201', '2026-10', undefined)).toBe('2026-11-06')
    expect(usualDueDate('EMP201', '2026-12', undefined)).toBe('2027-01-07')
    expect(usualDueDate('IRP6', '2027-P1', { yearEnd: 2 })).toBe('2026-08-31')
    expect(usualDueDate('IRP6', '2027-P2', { yearEnd: 2 })).toBe('2027-02-26')
    expect(usualDueDate('IRP6', '2026-P1', { yearEnd: 12 })).toBe('2026-06-30')
    expect(usualDueDate('ITR14', '2026', { yearEnd: 2 })).toBe('2027-02-26')
    expect(usualDueDate('ITR12', '2026', { yearEnd: 2 })).toBeNull()
  })
  it('knows financial years, leap years included', () => {
    expect(financialYear(2, 2028)).toEqual({ from: '2027-03-01', to: '2028-02-29' })
    expect(financialYear(12, 2026)).toEqual({ from: '2026-01-01', to: '2026-12-31' })
    expect(financialYear(6, 2026)).toEqual({ from: '2025-07-01', to: '2026-06-30' })
  })
  it('matches a year-end to the SARS rates for it: years ending 1 April to 31 March', () => {
    // The 2027 rates cover years ending from 1 April 2026 to 31 March 2027.
    const end = (month: number) => financialYear(month, endsInYear(month, 2027)).to
    expect([1, 2, 3, 4, 6, 12].map(end)).toEqual(['2027-01-31', '2027-02-28', '2027-03-31', '2026-04-30', '2026-06-30', '2026-12-31'])
  })
  it('names periods', () => expect(['2026-11', '2027-P2', '2026'].map(periodLabel)).toEqual(['Nov 2026', '2027 second payment', '2026']))
})
