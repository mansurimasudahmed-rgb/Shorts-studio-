import { describe, expect, it } from 'vitest'
import { applyRate, formatMoney, formatPercent, moneyInput, mulDiv, parseMoney } from './money'
import { addDays, addMonths, dateZA, daysBetween, formatDate, lastWeekday, parseDate, quarterLabel, quarterOf, quarterRange, taxYearOf, taxYearRange } from './dates'
import { parseCsv, toCsv } from './csv'
import { waNumber } from './phone'

describe('parseMoney', () => {
  it.each([
    ['R 1 234,56', 123456], ['1,234.56', 123456], ['1.234,56', 123456], ['R1234.5', 123450],
    ['1,234', 123400], ['1 234', 123400], ['1,234,567.89', 123456789], ['1 234 567,89', 123456789],
    ['(1,234.56)', -123456], ['-R50', -5000], ['R-50.00', -5000], ['50.00-', -5000], ['120.50 Dr', -12050],
    ['120.50Cr', 12050], ['ZAR 99', 9900], ['0', 0], ['-0.00', 0], ['.50', 50], ['12,5', 1250], ['R\u00a01\u00a0000,00', 100000],
    ['1.234.567', 123456700], ['+27.10', 2710],
  ])('%s', (text, cents) => expect(parseMoney(text)).toBe(cents))

  it.each(['', '  ', 'abc', 'R', '1.234', '1,23,456', '12 34', '1.2.3', '0,125', '1,234,56', '12abc', '9999999999999999', '--5x'])(
    'refuses %j', (text) => expect(parseMoney(text)).toBeNull())

  it('survives a round trip', () => {
    for (const c of [0, 1, 99, 100, 123456789, -5, -123456]) {
      expect(parseMoney(formatMoney(c))).toBe(c)
      expect(parseMoney(moneyInput(c))).toBe(c)
    }
  })
})

describe('money sums', () => {
  it('rounds halves away from zero', () => {
    expect(applyRate(1, 5000)).toBe(1)
    expect(applyRate(-1, 5000)).toBe(-1)
    expect(applyRate(3, 1000)).toBe(0)
    expect(mulDiv(11500, 1500, 11500)).toBe(1500)
  })
  it('stays exact where floating point would not', () => {
    expect(applyRate(9_999_999_999_999, 10_000)).toBe(9_999_999_999_999)
  })
  it('formats', () => {
    expect(formatMoney(123456)).toBe('R1,234.56')
    expect(formatMoney(-5)).toBe('-R0.05')
    expect(formatMoney(123456, { whole: true })).toBe('R1,235')
    expect(formatMoney(-20, { whole: true })).toBe('R0')
    expect(formatPercent(1500)).toBe('15%')
    expect(formatPercent(2750)).toBe('27.5%')
    expect(formatPercent(1234)).toBe('12.34%')
  })
})

describe('dates', () => {
  it('uses the South African day', () => {
    expect(dateZA(new Date('2026-12-31T22:30:00Z'))).toBe('2027-01-01')
  })
  it('does month and quarter sums', () => {
    expect(addMonths('2027-01-31', 1)).toBe('2027-02-28')
    expect(addMonths('2026-01-15', -1)).toBe('2025-12-15')
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29')
    expect(daysBetween('2026-12-30', '2027-01-02')).toBe(3)
    expect(quarterOf('2026-09-30')).toBe('2026-Q3')
    expect(quarterRange('2026-Q4')).toEqual({ from: '2026-10-01', to: '2026-12-31' })
    expect(quarterLabel('2026-Q4')).toBe('Oct to Dec 2026')
    expect(lastWeekday('2026-10-05')).toBe('2026-10-30')
    expect(formatDate('2026-12-05')).toBe('5 Dec 2026')
  })
  it('knows the tax year', () => {
    expect(taxYearOf('2026-02-28')).toBe(2026)
    expect(taxYearOf('2026-03-01')).toBe(2027)
    expect(taxYearRange(2028).to).toBe('2028-02-29')
  })
  it.each([['31/12/2026', '2026-12-31'], ['2026/1/5', '2026-01-05'], ['20261231', '2026-12-31'], ['5 Dec 2026', '2026-12-05'], ['05-Dec-26', '2026-12-05'], ['1/2/26', '2026-02-01'], ['2026-12-31 10:22', '2026-12-31']])(
    'reads %s', (t, d) => expect(parseDate(t)).toBe(d))
  it.each(['31/02/2026', '2026-13-01', 'yesterday', ''])('refuses %j', (t) => expect(parseDate(t)).toBeNull())
})

describe('csv', () => {
  it('reads commas, semicolons, quotes and blank lines', () => {
    expect(parseCsv('Date,Text,Amount\r\n2026-01-01,"Shop, ""Main""",-5\r\n\r\n')).toEqual([['Date', 'Text', 'Amount'], ['2026-01-01', 'Shop, "Main"', '-5']])
    expect(parseCsv('\ufeffDatum;Teks;Bedrag\n01/02/2026;Winkel, Kaap;1 234,56')).toEqual([['Datum', 'Teks', 'Bedrag'], ['01/02/2026', 'Winkel, Kaap', '1 234,56']])
  })
  it('disarms formulas but keeps numbers', () => {
    expect(toCsv([['=1+1', '-5.00', -5, 'a,b', null, '+27 82']])).toBe(`'=1+1,-5.00,-5,"a,b",,'+27 82\r\n`)
  })
})

describe('waNumber', () => {
  it.each([['082 123 4567', '27821234567'], ['+27 82 123 4567', '27821234567'], ['0027 82 123 4567', '27821234567'], ['27821234567', '27821234567'], ['+27 (0)82 123 4567', '27821234567'], ['821234567', '27821234567'], ['+44 7700 900123', '447700900123']])(
    '%s', (t, n) => expect(waNumber(t)).toBe(n))
  it.each(['', '12345', '082 123', 'call me', '0821234567890'])('refuses %j', (t) => expect(waNumber(t)).toBeNull())
})
