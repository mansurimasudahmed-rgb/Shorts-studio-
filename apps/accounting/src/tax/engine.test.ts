import { describe, expect, it } from 'vitest'
import {
  bracketTax, businessTax, emptyPersonal, medicalCreditMonthly, monthlyPayroll, personalTax, provisional, taxThreshold,
  turnoverTax, underestimatePenalty, vat201, vatInside, vatOnTop, vatRegistration, type PayrollInput, type PersonalInput,
} from './engine'
import type { YearRates } from './types'

const R = (rand: number) => Math.round(rand * 100)

// Made-up rates that are easy to check by hand. Real rates are tested in rates.test.ts.
const fake: YearRates = {
  year: 2000, personalPeriod: '', companyPeriod: '',
  personal: {
    brackets: [{ above: 0, base: 0, rate: 1000 }, { above: R(100_000), base: R(10_000), rate: 2000 }, { above: R(200_000), base: R(30_000), rate: 4000 }],
    rebates: { primary: R(5_000), secondary: R(2_000), tertiary: R(1_000) },
    medical: { main: R(100), first: R(100), extra: R(50) },
    interestExemption: { under65: R(1_000), from65: R(2_000) },
    retirement: { rate: 2750, cap: R(50_000) },
    gains: { exclusion: R(10_000), inclusion: 4000 },
  },
  business: {
    company: 2700, trust: 4500,
    sbc: [{ above: 0, base: 0, rate: 0 }, { above: R(100_000), base: 0, rate: 700 }, { above: R(400_000), base: R(21_000), rate: 2700 }],
    sbcTurnoverLimit: R(20_000_000),
    turnover: [{ above: 0, base: 0, rate: 0 }, { above: R(300_000), base: 0, rate: 100 }], turnoverLimit: R(1_000_000),
  },
  payroll: { uif: 100, uifMonthlyCeiling: R(17_712), sdl: 100, sdlAnnualExempt: R(500_000) },
  vat: { rate: 1500, compulsory: R(1_000_000), voluntary: R(50_000) },
}
const p = (x: Partial<PersonalInput>) => personalTax(fake.personal, { ...emptyPersonal, ...x })

describe('brackets', () => {
  it('changes at the edge, not one cent before', () => {
    const b = fake.personal.brackets
    expect(bracketTax(b, R(100_000))).toBe(R(10_000))
    expect(bracketTax(b, R(100_001))).toBe(R(10_000.2))
    expect(bracketTax(b, 0)).toBe(0)
    expect(bracketTax(b, -5)).toBe(0)
    expect(bracketTax(b, R(250_000))).toBe(R(50_000))
  })
})

describe('personal tax', () => {
  it('does a plain salary', () => {
    const r = p({ salary: R(150_000), paid: R(12_000) })
    expect([r.taxable, r.tax, r.due]).toEqual([R(150_000), R(15_000), R(3_000)])
    expect([r.effective, r.marginal]).toEqual([1000, 2000])
  })
  it('gives a refund when too much was paid', () => expect(p({ salary: R(150_000), paid: R(16_000) }).due).toBe(-R(1_000)))
  it('never goes below zero because of rebates or credits', () => {
    expect(p({ salary: R(40_000) }).tax).toBe(0)
    expect(p({ salary: R(60_000), medicalMembers: 6 }).tax).toBe(0)
    expect(p({}).effective).toBe(0)
  })
  it('gives older people the bigger rebates and thresholds', () => {
    expect(p({ salary: R(150_000), age: '65to74' }).tax).toBe(R(13_000))
    expect(p({ salary: R(150_000), age: '75plus' }).tax).toBe(R(12_000))
    expect(taxThreshold(fake.personal, 'under65')).toBe(R(50_000))
    expect(taxThreshold(fake.personal, '75plus')).toBe(R(80_000))
  })
  it('exempts interest up to the limit', () => {
    expect(p({ interest: R(900) }).taxable).toBe(0)
    expect(p({ interest: R(1_500) }).taxable).toBe(R(500))
    expect(p({ interest: R(1_500), age: '65to74' }).taxable).toBe(0)
  })
  it('taxes part of a capital gain', () => {
    expect(p({ capitalGain: R(10_000) }).taxable).toBe(0)
    expect(p({ capitalGain: R(60_000) }).taxable).toBe(R(20_000))
  })
  it('limits retirement contributions three ways', () => {
    expect(p({ salary: R(100_000), retirement: R(10_000) }).taxable).toBe(R(90_000))
    expect(p({ salary: R(100_000), retirement: R(30_000) }).taxable).toBe(R(72_500))
    expect(p({ salary: R(400_000), retirement: R(90_000) }).taxable).toBe(R(350_000))
  })
  it('counts medical credits by member and month', () => {
    expect([0, 1, 2, 4].map((n) => medicalCreditMonthly(fake.personal, n))).toEqual([0, R(100), R(200), R(300)])
    expect(p({ salary: R(150_000), medicalMembers: 4, medicalMonths: 6 }).tax).toBe(R(15_000 - 1_800))
  })
  it('adds the extra credit for large medical costs', () => {
    // Credit 2,400. Costs (20,000 - 9,600) + 10,000 = 20,400, less 7.5% of 150,000 = 9,150. A quarter is 2,287.50.
    expect(p({ salary: R(150_000), medicalMembers: 2, medicalFees: R(20_000), medicalOutOfPocket: R(10_000) }).tax).toBe(R(15_000 - 2_400 - 2_287.5))
    // From 65: 33.3% of (20,000 - 7,200) + 10,000 = 7,592.40.
    expect(p({ age: '65to74', salary: R(150_000), medicalMembers: 2, medicalFees: R(20_000), medicalOutOfPocket: R(10_000) }).tax).toBe(R(13_000 - 2_400 - 7_592.4))
  })
  it('shows working that adds up', () => {
    const r = p({ salary: R(150_000), interest: R(3_000), retirement: R(5_000), otherDeductions: R(1_000), medicalMembers: 1, paid: R(100) })
    const at = r.steps.findIndex((s) => s.label === 'Taxable income')
    expect(r.steps.slice(0, at).reduce((t, s) => t + s.amount!, 0)).toBe(r.taxable)
  })
})

describe('business tax', () => {
  const biz = (kind: 'company' | 'sbc' | 'trust', profit: number, loss = 0) => businessTax(fake.business, { kind, profit: R(profit), lossBroughtForward: R(loss), paid: 0 })
  it('uses the right rate for each kind', () => {
    expect(biz('company', 100_000).tax).toBe(R(27_000))
    expect(biz('trust', 100_000).tax).toBe(R(45_000))
    expect(biz('sbc', 500_000).tax).toBe(R(48_000))
  })
  it('makes no tax on a loss and carries it forward', () => {
    const r = biz('company', -50_000, 20_000)
    expect([r.tax, r.taxable, r.lossCarriedForward]).toEqual([0, 0, R(70_000)])
  })
  it('uses a small loss in full but limits a large one to 80%', () => {
    expect(biz('company', 900_000, 900_000)).toMatchObject({ taxable: 0, lossCarriedForward: 0 })
    expect(biz('company', 2_000_000, 5_000_000)).toMatchObject({ taxable: R(400_000), lossCarriedForward: R(3_400_000) })
    expect(biz('company', 1_100_000, 5_000_000)).toMatchObject({ taxable: R(100_000) })
  })
  it('does turnover tax and says when a business is too big', () => {
    expect(turnoverTax(fake.business, R(500_000))).toMatchObject({ tax: R(2_000), qualifies: true })
    expect(turnoverTax(fake.business, R(1_000_000.01)).qualifies).toBe(false)
  })
})

describe('VAT', () => {
  it('adds and removes VAT', () => {
    expect(vatInside(R(115), 1500)).toBe(R(15))
    expect(vatOnTop(R(100), 1500)).toBe(R(15))
    for (const excl of [1, 333, 99_999, 1_234_567]) expect(vatInside(excl + vatOnTop(excl, 1500), 1500)).toBe(vatOnTop(excl, 1500))
  })
  it('fills in the VAT201', () => {
    const l = (type: 'income' | 'expense', amount: number, vat: number, treatment: 'standard' | 'zero' | 'exempt' | 'none', capital = false) => ({ type, amount: R(amount), vat: R(vat), treatment, capital })
    const v = vat201([l('income', 1150, 150, 'standard'), l('income', 200, 0, 'zero'), l('income', 300, 0, 'exempt'), l('expense', 230, 30, 'standard'), l('expense', 460, 60, 'standard', true), l('expense', 99, 0, 'none'), l('income', -115, -15, 'standard')])
    expect(v).toEqual({ field1: R(1035), field2: R(200), field3: R(300), field4: R(135), field14: R(60), field15: R(30), outputVat: R(135), inputVat: R(90), due: R(45) })
  })
  it('says who must register', () => {
    expect([R(1_000_000.01), R(1_000_000), R(50_000)].map((x) => vatRegistration(fake.vat, x))).toEqual(['must', 'may', 'no'])
  })
})

describe('provisional tax', () => {
  const who = { who: 'individual', age: 'under65', medicalMembers: 0 } as const
  it('splits the year in two', () => {
    const base = { ...who, estimate: R(150_000), paye: R(1_000), firstPayment: 0 }
    expect(provisional(fake, 1, base).payable).toBe(R(6_500))
    expect(provisional(fake, 2, { ...base, firstPayment: R(6_500) }).payable).toBe(R(7_500))
    expect(provisional(fake, 1, { ...base, paye: R(99_000) }).payable).toBe(0)
    expect(provisional(fake, 1, { ...base, who: 'company' }).yearTax).toBe(R(40_500))
  })
  it('works out the penalty for a low estimate', () => {
    const small = { actual: R(200_000), basicAmount: R(190_000), paidByDeadline: R(15_000) }
    expect(underestimatePenalty(fake, who, { ...small, estimate: R(180_000) })).toBe(0)
    // Tax on 90% (180,000) is 21,000. Short by 6,000. 20% is 1,200.
    expect(underestimatePenalty(fake, who, { ...small, estimate: R(150_000) })).toBe(R(1_200))
    expect(underestimatePenalty(fake, who, { ...small, estimate: R(150_000), basicAmount: R(150_000) })).toBe(0)
    // Over R1 million the test is 80% and the basic amount does not help.
    expect(underestimatePenalty(fake, who, { actual: R(2_000_000), estimate: R(1_600_000), basicAmount: 0, paidByDeadline: 0 })).toBe(0)
    expect(underestimatePenalty(fake, who, { actual: R(2_000_000), estimate: R(1_500_000), basicAmount: R(1_000_000), paidByDeadline: R(565_000) })).toBe(R(4_000))
  })
})

describe('payroll', () => {
  const pay = (x: Partial<PayrollInput>) => monthlyPayroll(fake.personal, fake.payroll, { age: 'under65', salary: 0, bonus: 0, retirement: 0, medicalMembers: 0, paysSdl: true, ...x })
  it('does a month', () => {
    const r = pay({ salary: R(12_500) })
    expect(r).toMatchObject({ paye: R(1_250), uifEmployee: R(125), sdl: R(125), takeHome: R(11_125), costToEmployer: R(12_750), toSars: R(1_625) })
  })
  it('caps UIF, skips SDL for small employers and taxes a bonus once', () => {
    expect(pay({ salary: R(50_000) }).uifEmployee).toBe(R(177.12))
    expect(pay({ salary: R(12_500), paysSdl: false }).sdl).toBe(0)
    expect(pay({ salary: R(12_500), bonus: R(10_000) }).paye).toBe(R(1_250 + 2_000))
  })
  it('never makes PAYE negative', () => expect(pay({ salary: R(5_000), medicalMembers: 5 }).paye).toBe(0))
  it('lowers PAYE for retirement contributions', () => {
    const r = pay({ salary: R(12_500), retirement: R(1_000) })
    expect(r.paye).toBe(R((3_000 + 0) / 12 + (150_000 - 12_000 - 100_000) * 0.2 / 12 + (10_000 - 5_000 - 3_000) / 12))
    expect(r.takeHome).toBe(R(12_500) - r.paye - R(125) - R(1_000))
  })
})
