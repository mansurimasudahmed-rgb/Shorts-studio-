import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { bracketTax, businessTax, emptyPersonal, monthlyPayroll, personalTax, taxThreshold, turnoverTax, vatRegistration } from './engine'
import { hasRates, LATEST, RATES, ratesFor, SARS_CHECKED } from './rates'
import type { AgeGroup, Bracket } from './types'

const R = (rand: number) => Math.round(rand * 100)
const AGES: AgeGroup[] = ['under65', '65to74', '75plus']
const year = (y: number) => { expect(hasRates(y)).toBe(true); return ratesFor(y) }

/** SARS prints base amounts in whole rand, so a base may differ from the exact sum by up to a rand. */
function checkTable(brackets: Bracket[]) {
  expect(brackets[0]).toMatchObject({ above: 0, base: 0 })
  brackets.slice(1).forEach((b, i) => {
    const below = brackets[i]!
    expect(b.above).toBeGreaterThan(below.above)
    expect(b.rate).toBeGreaterThan(below.rate)
    expect(Math.abs(b.base - bracketTax(brackets.slice(0, i + 1), b.above))).toBeLessThanOrEqual(100)
  })
}

it('has been checked against SARS, newest year first', () => {
  expect(SARS_CHECKED).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  expect(RATES.map((r) => r.year)).toEqual([2027, 2026, 2025])
  expect(LATEST.year).toBe(2027)
})

describe.each(RATES.map((r) => [r.year, r] as const))('rates for %i', (y, r) => {
  it('has tables whose rows join up', () => { checkTable(r.personal.brackets); checkTable(r.business.sbc); checkTable(r.business.turnover) })

  // SARS prints whole rand and rounds along the way, so an exact sum can sit up to 53c from the printed one.
  it('gives the monthly PAYE that SARS prints, for every row and age', () => {
    const rows = readFileSync(new URL(`./sars/paye-${y}.csv`, import.meta.url), 'utf8').trim().split('\n').slice(1).map((l) => l.split(',').map(Number))
    expect(rows.length).toBeGreaterThan(1000)
    const wrong: string[] = []
    for (const [yearly, ...expected] of rows) AGES.forEach((age, i) => {
      const { paye } = monthlyPayroll(r.personal, r.payroll, { age, salary: R(yearly! / 12), bonus: 0, retirement: 0, medicalMembers: 0, paysSdl: false })
      if (Math.abs(paye / 100 - expected[i]!) > 0.535) wrong.push(`${yearly} ${age}: ${paye / 100}, SARS ${expected[i]}`)
    })
    expect(wrong).toEqual([])
  })
})

describe('figures SARS publishes', () => {
  it('has the tax-free income for each age', () => {
    const tidy = (y: number) => AGES.map((a) => Math.round(taxThreshold(year(y).personal, a) / 100))
    ;[[2027, [99_000, 153_250, 171_300]], [2026, [95_750, 148_217, 165_689]], [2025, [95_750, 148_217, 165_689]]].forEach(([y, want]) => {
      tidy(y as number).forEach((got, i) => expect(Math.abs(got - (want as number[])[i]!)).toBeLessThanOrEqual(1))
    })
  })
  it('does turnover tax with the 2027 bands and limit', () => {
    const b = year(2027).business
    expect([600_000, 950_000, 1_400_000, 2_300_000].map((t) => turnoverTax(b, R(t)).tax)).toEqual([0, R(3_500), R(12_500), R(39_500)])
    expect(turnoverTax(b, R(2_300_000)).qualifies).toBe(true)
    expect(turnoverTax(year(2026).business, R(1_000_000))).toMatchObject({ tax: R(14_150), qualifies: true })
    expect(turnoverTax(year(2026).business, R(1_000_001)).qualifies).toBe(false)
  })
  it('does small business and company tax', () => {
    const tax = (y: number, kind: 'sbc' | 'company', profit: number) => businessTax(year(y).business, { kind, profit: R(profit), lossBroughtForward: 0, paid: 0 }).tax
    expect(tax(2027, 'sbc', 99_000)).toBe(0)
    expect(tax(2027, 'sbc', 700_000)).toBe(R(57_470 + 40_500))
    expect(tax(2026, 'sbc', 700_000)).toBe(R(57_698 + 40_500))
    expect(tax(2027, 'company', 700_000)).toBe(R(189_000))
  })
  it('raises the VAT registration limits from 2027', () => {
    expect([R(2_300_000), R(2_300_001), R(120_000), R(120_001)].map((s) => vatRegistration(year(2027).vat, s))).toEqual(['may', 'must', 'no', 'may'])
    expect(vatRegistration(year(2026).vat, R(1_000_001))).toBe('must')
  })
  it('gets the same answer as example 5 in SARS\'s capital gains guide', () => {
    // Issue 13, person D: 27.5% is taken on income including the gain, so R55,275 of R75,000 is allowed.
    const y2024 = { ...year(2025).personal, rebates: { primary: R(14_958), secondary: 0, tertiary: 0 } }
    const r = personalTax(y2024, { ...emptyPersonal, salary: R(165_000), capitalGain: R(130_000), retirement: R(75_000), otherDeductions: R(14_573), medicalOutOfPocket: R(15_000) })
    expect(r.steps.find((s) => s.label === 'Less retirement contributions')!.amount).toBe(-R(55_275))
    expect(r.taxable).toBe(R(131_152))
    expect(Math.abs(r.tax - R(7_358.36))).toBeLessThanOrEqual(20)
  })
})
