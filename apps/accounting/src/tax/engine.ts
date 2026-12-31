import { applyRate, formatMoney, formatPercent, mulDiv, type Bps, type Cents } from '../lib/money'
import type { AgeGroup, Bracket, PayrollRates, PersonalRates, Step, VatRates, YearRates } from './types'

const atLeastZero = (n: Cents) => Math.max(0, n)

export function findBracket(brackets: Bracket[], amount: Cents): Bracket {
  let found = brackets[0]!
  for (const b of brackets) if (amount > b.above) found = b
  return found
}

export function bracketTax(brackets: Bracket[], amount: Cents): Cents {
  if (amount <= 0) return 0
  const b = findBracket(brackets, amount)
  return b.base + applyRate(amount - b.above, b.rate)
}

function bracketNote(brackets: Bracket[], amount: Cents): string {
  if (amount <= 0) return 'Nothing to tax'
  const b = findBracket(brackets, amount)
  const part = `${formatPercent(b.rate)} of the amount above ${formatMoney(b.above, { whole: true })}`
  if (b.above === 0) return `${formatPercent(b.rate)} of the full amount`
  return b.base === 0 ? part : `${formatMoney(b.base, { whole: true })} plus ${part}`
}

// ---------------------------------------------------------------- Individuals

export function rebateFor(r: PersonalRates, age: AgeGroup): Cents {
  return r.rebates.primary + (age !== 'under65' ? r.rebates.secondary : 0) + (age === '75plus' ? r.rebates.tertiary : 0)
}

/** The income below which nobody of this age pays tax. */
export function taxThreshold(r: PersonalRates, age: AgeGroup): Cents {
  const rebate = rebateFor(r, age)
  const b = [...r.brackets].reverse().find((x) => x.base < rebate) ?? r.brackets[0]!
  return b.above + mulDiv(rebate - b.base, 10_000, b.rate)
}

/** Members covered by the medical scheme, counting the main member. */
export function medicalCreditMonthly(r: PersonalRates, members: number): Cents {
  if (members <= 0) return 0
  return r.medical.main + (members > 1 ? r.medical.first : 0) + Math.max(0, members - 2) * r.medical.extra
}

export interface PersonalInput {
  age: AgeGroup
  salary: Cents
  /** Rental, freelance or sole-trader profit after expenses. A loss may be negative. */
  otherIncome: Cents
  interest: Cents
  /** Capital gain for the year before the annual exclusion. */
  capitalGain: Cents
  retirement: Cents
  otherDeductions: Cents
  medicalMembers: number
  medicalMonths: number
  /** Scheme contributions actually paid in the year. */
  medicalFees: Cents
  /** Medical costs the scheme did not pay back. */
  medicalOutOfPocket: Cents
  disability: boolean
  /** PAYE and provisional tax already paid for the year. */
  paid: Cents
}

export const emptyPersonal: PersonalInput = {
  age: 'under65', salary: 0, otherIncome: 0, interest: 0, capitalGain: 0, retirement: 0, otherDeductions: 0,
  medicalMembers: 0, medicalMonths: 12, medicalFees: 0, medicalOutOfPocket: 0, disability: false, paid: 0,
}

export interface PersonalResult {
  taxable: Cents
  tax: Cents
  /** Positive: still to pay. Negative: refund. */
  due: Cents
  effective: Bps
  marginal: Bps
  steps: Step[]
}

export function personalTax(r: PersonalRates, i: PersonalInput): PersonalResult {
  const steps: Step[] = []
  const line = (label: string, amount: Cents, note?: string) => { if (amount !== 0) steps.push({ label, amount, note }) }

  const exemption = i.age === 'under65' ? r.interestExemption.under65 : r.interestExemption.from65
  const interest = atLeastZero(i.interest - exemption)
  const gain = applyRate(atLeastZero(i.capitalGain - r.gains.exclusion), r.gains.inclusion)

  line('Salary and bonuses', i.salary)
  line('Other income after expenses', i.otherIncome)
  if (i.interest > 0) steps.push({ label: 'Interest that is taxed', amount: interest, note: `First ${formatMoney(exemption, { whole: true })} is exempt` })
  if (i.capitalGain > 0) {
    steps.push({ label: 'Capital gain that is taxed', amount: gain, note: `${formatPercent(r.gains.inclusion)} of the gain above ${formatMoney(r.gains.exclusion, { whole: true })}` })
  }

  const beforeGain = i.salary + i.otherIncome + interest
  const income = beforeGain + gain
  // The limit uses the higher of pay and taxable income, and cannot create a loss.
  const limit = Math.min(r.retirement.cap, applyRate(atLeastZero(Math.max(i.salary, income)), r.retirement.rate))
  const retirement = Math.min(i.retirement, limit, atLeastZero(beforeGain))
  if (i.retirement > 0) {
    steps.push({
      label: 'Less retirement contributions', amount: -retirement,
      note: retirement < i.retirement
        ? `Limited this year. ${formatMoney(i.retirement - retirement)} carries over to next year`
        : `Within the ${formatPercent(r.retirement.rate)} limit`,
    })
  }
  line('Less other deductions', -i.otherDeductions)

  const taxable = atLeastZero(income - retirement - i.otherDeductions)
  steps.push({ label: 'Taxable income', amount: taxable, kind: 'total' })

  const gross = bracketTax(r.brackets, taxable)
  steps.push({ label: 'Tax on that income', amount: gross, note: bracketNote(r.brackets, taxable) })

  const rebate = rebateFor(r, i.age)
  steps.push({ label: 'Less rebate', amount: -rebate, note: i.age === 'under65' ? 'Primary' : i.age === '65to74' ? 'Primary and secondary' : 'Primary, secondary and tertiary' })
  const afterRebate = atLeastZero(gross - rebate)

  const credit = medicalCreditMonthly(r, i.medicalMembers) * i.medicalMonths
  if (credit > 0) steps.push({ label: 'Less medical scheme credit', amount: -credit, note: `${i.medicalMembers} covered for ${i.medicalMonths} months` })
  const extra = extraMedicalCredit(i, credit, taxable)
  if (extra > 0) steps.push({ label: 'Less extra medical costs credit', amount: -extra })

  const tax = atLeastZero(afterRebate - credit - extra)
  steps.push({ label: 'Tax for the year', amount: tax, kind: 'total' })
  line('Less tax already paid', -i.paid)
  const due = tax - i.paid
  steps.push({ label: due < 0 ? 'Refund' : 'Still to pay', amount: Math.abs(due), kind: 'total' })

  return {
    taxable, tax, due, steps,
    effective: taxable > 0 ? mulDiv(tax, 10_000, taxable) : 0,
    marginal: tax > 0 ? findBracket(r.brackets, taxable).rate : 0,
  }
}

function extraMedicalCredit(i: PersonalInput, credit: Cents, taxable: Cents): Cents {
  if (i.age !== 'under65' || i.disability) {
    return applyRate(atLeastZero(i.medicalFees - 3 * credit) + i.medicalOutOfPocket, 3330)
  }
  const costs = atLeastZero(i.medicalFees - 4 * credit) + i.medicalOutOfPocket
  return applyRate(atLeastZero(costs - applyRate(taxable, 750)), 2500)
}

// ---------------------------------------------------------------- Businesses

export type BusinessKind = 'company' | 'sbc' | 'trust'

export interface BusinessInput {
  kind: BusinessKind
  /** Profit after expenses, before any loss brought forward. */
  profit: Cents
  lossBroughtForward: Cents
  paid: Cents
}

export interface BusinessResult {
  taxable: Cents
  tax: Cents
  due: Cents
  effective: Bps
  lossCarriedForward: Cents
  steps: Step[]
}

export function businessTax(r: YearRates['business'], i: BusinessInput): BusinessResult {
  const steps: Step[] = [{ label: i.profit < 0 ? 'Loss for the year' : 'Profit for the year', amount: i.profit }]
  const profit = atLeastZero(i.profit)
  // Companies may only set a loss against the higher of R1 million and 80% of the profit.
  const limit = i.kind === 'trust' ? profit : Math.max(100_000_000, applyRate(profit, 8000))
  const used = Math.min(i.lossBroughtForward, profit, limit)
  if (i.lossBroughtForward > 0) {
    steps.push({ label: 'Less loss from earlier years', amount: -used, note: used < Math.min(i.lossBroughtForward, profit) ? 'Limited to 80% of the profit' : undefined })
  }
  const taxable = profit - used
  steps.push({ label: 'Taxable income', amount: taxable, kind: 'total' })

  const rate = i.kind === 'trust' ? r.trust : r.company
  const tax = i.kind === 'sbc' ? bracketTax(r.sbc, taxable) : applyRate(taxable, rate)
  steps.push({ label: 'Tax for the year', amount: tax, kind: 'total', note: i.kind === 'sbc' ? bracketNote(r.sbc, taxable) : `${formatPercent(rate)} of taxable income` })
  if (i.paid) steps.push({ label: 'Less tax already paid', amount: -i.paid })
  const due = tax - i.paid
  steps.push({ label: due < 0 ? 'Refund' : 'Still to pay', amount: Math.abs(due), kind: 'total' })

  return {
    taxable, tax, due, steps,
    effective: taxable > 0 ? mulDiv(tax, 10_000, taxable) : 0,
    lossCarriedForward: i.lossBroughtForward - used + atLeastZero(-i.profit),
  }
}

export interface TurnoverResult { qualifies: boolean; tax: Cents; effective: Bps; steps: Step[] }

export function turnoverTax(r: YearRates['business'], turnover: Cents): TurnoverResult {
  const amount = atLeastZero(turnover)
  const qualifies = amount <= r.turnoverLimit
  const tax = bracketTax(r.turnover, amount)
  return {
    qualifies, tax,
    effective: amount > 0 ? mulDiv(tax, 10_000, amount) : 0,
    steps: [
      { label: 'Taxable turnover', amount },
      { label: 'Turnover tax for the year', amount: tax, kind: 'total', note: bracketNote(r.turnover, amount) },
    ],
  }
}

// ---------------------------------------------------------------- VAT

export const vatInside = (inclusive: Cents, rate: Bps): Cents => mulDiv(inclusive, rate, 10_000 + rate)
export const vatOnTop = (exclusive: Cents, rate: Bps): Cents => applyRate(exclusive, rate)

export type VatTreatment = 'standard' | 'zero' | 'exempt' | 'none'

export interface VatLine {
  type: 'income' | 'expense'
  /** Amount including VAT. Refunds are negative. */
  amount: Cents
  vat: Cents
  treatment: VatTreatment
  capital: boolean
}

/** Names follow the boxes on SARS's VAT201 form. */
export interface Vat201 {
  field1: Cents
  field2: Cents
  field3: Cents
  field4: Cents
  field14: Cents
  field15: Cents
  outputVat: Cents
  inputVat: Cents
  /** Positive: pay SARS. Negative: refund. */
  due: Cents
}

export function vat201(lines: VatLine[]): Vat201 {
  const t: Vat201 = { field1: 0, field2: 0, field3: 0, field4: 0, field14: 0, field15: 0, outputVat: 0, inputVat: 0, due: 0 }
  for (const l of lines) {
    if (l.type === 'income') {
      if (l.treatment === 'standard') { t.field1 += l.amount; t.field4 += l.vat }
      else if (l.treatment === 'zero') t.field2 += l.amount
      else if (l.treatment === 'exempt') t.field3 += l.amount
    } else if (l.treatment === 'standard') {
      if (l.capital) t.field14 += l.vat
      else t.field15 += l.vat
    }
  }
  t.outputVat = t.field4
  t.inputVat = t.field14 + t.field15
  t.due = t.outputVat - t.inputVat
  return t
}

export function vatRegistration(r: VatRates, yearlySales: Cents): 'must' | 'may' | 'no' {
  return yearlySales > r.compulsory ? 'must' : yearlySales > r.voluntary ? 'may' : 'no'
}

// ---------------------------------------------------------------- Provisional tax

export interface ProvisionalInput {
  who: 'individual' | BusinessKind
  estimate: Cents
  age: AgeGroup
  medicalMembers: number
  /** PAYE already taken off in the period (first six months, or the full year). */
  paye: Cents
  /** Only used for the second payment. */
  firstPayment: Cents
}

export function yearTaxFor(r: YearRates, i: Pick<ProvisionalInput, 'who' | 'age' | 'medicalMembers'>, taxable: Cents): Cents {
  const amount = atLeastZero(taxable)
  if (i.who === 'individual') {
    return atLeastZero(bracketTax(r.personal.brackets, amount) - rebateFor(r.personal, i.age) - medicalCreditMonthly(r.personal, i.medicalMembers) * 12)
  }
  if (i.who === 'sbc') return bracketTax(r.business.sbc, amount)
  return applyRate(amount, i.who === 'trust' ? r.business.trust : r.business.company)
}

export interface ProvisionalResult { yearTax: Cents; payable: Cents; steps: Step[] }

export function provisional(r: YearRates, payment: 1 | 2, i: ProvisionalInput): ProvisionalResult {
  const yearTax = yearTaxFor(r, i, i.estimate)
  const steps: Step[] = [
    { label: 'Estimated taxable income for the year', amount: i.estimate },
    { label: 'Tax on the full year', amount: yearTax, note: i.who === 'individual' ? 'After rebates and medical credits' : undefined },
  ]
  let owed = yearTax
  if (payment === 1) {
    owed = mulDiv(yearTax, 1, 2)
    steps.push({ label: 'Half of that', amount: owed })
  } else if (i.firstPayment) {
    owed -= i.firstPayment
    steps.push({ label: 'Less first payment', amount: -i.firstPayment })
  }
  if (i.paye) steps.push({ label: payment === 1 ? 'Less PAYE for the first six months' : 'Less PAYE for the full year', amount: -i.paye })
  const payable = atLeastZero(owed - i.paye)
  steps.push({ label: payment === 1 ? 'First payment' : 'Second payment', amount: payable, kind: 'total' })
  return { yearTax, payable, steps }
}

export interface PenaltyInput {
  estimate: Cents
  actual: Cents
  /** Taxable income on the latest assessment, as shown on the IRP6. */
  basicAmount: Cents
  /** PAYE and provisional tax paid by the second deadline. */
  paidByDeadline: Cents
}

/** The 20% penalty for a second estimate that turned out too low. */
export function underestimatePenalty(r: YearRates, who: Pick<ProvisionalInput, 'who' | 'age' | 'medicalMembers'>, i: PenaltyInput): Cents {
  const million = 100_000_000
  if (i.actual > million) {
    if (i.estimate >= applyRate(i.actual, 8000)) return 0
    return applyRate(atLeastZero(yearTaxFor(r, who, applyRate(i.actual, 8000)) - i.paidByDeadline), 2000)
  }
  if (i.estimate >= applyRate(i.actual, 9000) || i.estimate >= i.basicAmount) return 0
  const target = Math.min(yearTaxFor(r, who, applyRate(i.actual, 9000)), yearTaxFor(r, who, i.basicAmount))
  return applyRate(atLeastZero(target - i.paidByDeadline), 2000)
}

// ---------------------------------------------------------------- Payroll

export interface PayrollInput {
  age: AgeGroup
  salary: Cents
  /** Once-off this month, such as a 13th cheque. */
  bonus: Cents
  retirement: Cents
  medicalMembers: number
  /** False when the employer's yearly payroll is below the levy limit. */
  paysSdl: boolean
}

export interface PayrollResult {
  paye: Cents
  uifEmployee: Cents
  uifEmployer: Cents
  sdl: Cents
  takeHome: Cents
  costToEmployer: Cents
  /** What the employer pays SARS on the EMP201 for this employee. */
  toSars: Cents
  steps: Step[]
}

export function monthlyPayroll(personal: PersonalRates, r: PayrollRates, i: PayrollInput): PayrollResult {
  const gross = i.salary + i.bonus
  const allowed = (pay: Cents) => Math.min(i.retirement, applyRate(pay, personal.retirement.rate), Math.floor(personal.retirement.cap / 12))
  const yearly = (i.salary - allowed(i.salary)) * 12
  const rebate = rebateFor(personal, i.age)
  const taxOn = (amount: Cents) => atLeastZero(bracketTax(personal.brackets, amount) - rebate)
  const regular = mulDiv(taxOn(yearly), 1, 12)
  const credit = medicalCreditMonthly(personal, i.medicalMembers)
  const onBonus = i.bonus > 0 ? taxOn(yearly + i.bonus) - taxOn(yearly) : 0
  const paye = atLeastZero(regular - credit) + onBonus

  const uifBase = Math.min(gross, r.uifMonthlyCeiling)
  const uif = applyRate(uifBase, r.uif)
  const sdl = i.paysSdl ? applyRate(gross - allowed(i.salary), r.sdl) : 0
  const takeHome = gross - paye - uif - i.retirement

  const steps: Step[] = [
    { label: 'Pay this month', amount: gross },
    { label: 'Yearly pay used for the tax sum', amount: yearly, note: i.retirement ? '12 months, after retirement contributions' : '12 months of regular pay' },
    { label: 'Tax on regular pay', amount: regular, note: 'Yearly tax after rebate, divided by 12' },
  ]
  if (credit) steps.push({ label: 'Less medical scheme credit', amount: -Math.min(credit, regular) })
  if (onBonus) steps.push({ label: 'Tax on the bonus', amount: onBonus, note: 'Extra yearly tax the bonus adds' })
  steps.push(
    { label: 'PAYE', amount: paye, kind: 'total' },
    { label: 'UIF from employee', amount: uif, note: `${formatPercent(r.uif)} of pay up to ${formatMoney(r.uifMonthlyCeiling, { whole: true })}` },
  )
  if (i.retirement) steps.push({ label: 'Retirement contribution', amount: i.retirement })
  steps.push(
    { label: 'Take-home pay', amount: takeHome, kind: 'total' },
    { label: 'UIF from employer', amount: uif },
    { label: 'Skills levy (SDL)', amount: sdl, note: i.paysSdl ? formatPercent(r.sdl) : `Not due below ${formatMoney(r.sdlAnnualExempt, { whole: true })} yearly payroll` },
    { label: 'Employer pays SARS', amount: paye + uif + uif + sdl, kind: 'total' },
  )
  return { paye, uifEmployee: uif, uifEmployer: uif, sdl, takeHome, costToEmployer: gross + uif + sdl, toSars: paye + uif * 2 + sdl, steps }
}
