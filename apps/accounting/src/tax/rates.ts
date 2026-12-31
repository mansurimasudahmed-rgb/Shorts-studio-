import type { IsoDate } from '../lib/dates'
import type { Bracket, YearRates } from './types'

const R = (rand: number) => Math.round(rand * 100)
/** [above, base tax, percent], in rand, exactly as SARS prints them. */
const table = (...rows: [number, number, number][]): Bracket[] => rows.map(([above, base, percent]) => ({ above: R(above), base: R(base), rate: Math.round(percent * 100) }))

/** The day every figure below was compared with SARS's own pages. The build fails while this is null. */
export const SARS_CHECKED: IsoDate | null = null

const payroll = { uif: 100, uifMonthlyCeiling: R(17_712), sdl: 100, sdlAnnualExempt: R(500_000) }

export const RATES: YearRates[] = [
  {
    year: 2027, personalPeriod: '1 March 2026 to 28 February 2027', companyPeriod: 'years ending 1 April 2026 to 31 March 2027',
    personal: {
      brackets: table([0, 0, 18], [245_100, 44_118, 26], [383_100, 79_998, 31], [530_200, 125_599, 36], [695_800, 185_215, 39], [887_000, 259_783, 41], [1_878_600, 666_339, 45]),
      rebates: { primary: R(17_820), secondary: R(9_765), tertiary: R(3_249) },
      medical: { main: R(376), first: R(376), extra: R(254) },
      interestExemption: { under65: R(23_800), from65: R(34_500) },
      retirement: { rate: 2750, cap: R(430_000) },
      gains: { exclusion: R(50_000), inclusion: 4000 },
    },
    business: {
      company: 2700, trust: 4500,
      sbc: table([0, 0, 0], [99_000, 0, 7], [365_000, 18_620, 21], [550_000, 57_470, 27]), sbcTurnoverLimit: R(20_000_000),
      turnover: table([0, 0, 0], [335_000, 0, 1], [500_000, 1_650, 2], [750_000, 6_650, 3]), turnoverLimit: R(2_300_000),
    },
    payroll, vat: { rate: 1500, compulsory: R(2_300_000), voluntary: R(120_000) },
  },
]

export const LATEST = RATES[0]!
export const ratesFor = (year: number): YearRates => RATES.find((r) => r.year === year) ?? LATEST
export const hasRates = (year: number) => RATES.some((r) => r.year === year)
export const VAT_RATE = LATEST.vat.rate
