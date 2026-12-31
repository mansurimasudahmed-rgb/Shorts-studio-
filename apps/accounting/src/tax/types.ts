import type { Bps, Cents } from '../lib/money'

/** Tax is `base` plus `rate` on whatever is above `above`. This is how SARS prints its tables. */
export interface Bracket {
  above: Cents
  base: Cents
  rate: Bps
}

export interface PersonalRates {
  brackets: Bracket[]
  rebates: { primary: Cents; secondary: Cents; tertiary: Cents }
  /** Monthly medical scheme fees tax credit. */
  medical: { main: Cents; first: Cents; extra: Cents }
  interestExemption: { under65: Cents; from65: Cents }
  retirement: { rate: Bps; cap: Cents }
  gains: { exclusion: Cents; inclusion: Bps }
}

export interface BusinessRates {
  company: Bps
  trust: Bps
  sbc: Bracket[]
  sbcTurnoverLimit: Cents
  turnover: Bracket[]
  turnoverLimit: Cents
}

export interface PayrollRates {
  uif: Bps
  uifMonthlyCeiling: Cents
  sdl: Bps
  sdlAnnualExempt: Cents
}

export interface VatRates {
  rate: Bps
  compulsory: Cents
  voluntary: Cents
}

export interface YearRates {
  year: number
  /** Individuals and turnover tax: 1 March to end of February. */
  personalPeriod: string
  /** Companies: financial years ending in this window. */
  companyPeriod: string
  personal: PersonalRates
  business: BusinessRates
  payroll: PayrollRates
  vat: VatRates
}

export type AgeGroup = 'under65' | '65to74' | '75plus'

/** One line of working, in the order a person would do the sum. */
export interface Step {
  label: string
  amount?: Cents
  note?: string
  kind?: 'line' | 'total'
}
