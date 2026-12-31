import type { IsoDate } from '../lib/dates'
import type { Bracket, YearRates } from './types'

const R = (rand: number) => Math.round(rand * 100)
/** [above, base tax, percent], in rand, exactly as SARS prints them. */
const table = (...rows: [number, number, number][]): Bracket[] => rows.map(([above, base, percent]) => ({ above: R(above), base: R(base), rate: Math.round(percent * 100) }))

/**
 * The day every figure below was compared with these SARS pages:
 *   /tax-rates/income-tax/rates-of-tax-for-individuals/  /tax-rates/medical-tax-credit-rates/
 *   /tax-rates/income-tax/interest-and-dividends/        /tax-rates/income-tax/capital-gains-tax-cgt/
 *   /tax-rates/income-tax/companies-trusts-and-small-business-corporations-sbc/
 *   /tax-rates/turnover-tax/  /types-of-tax/unemployment-insurance-fund/  /types-of-tax/skills-development-levy/
 * and the Budget Tax Guides of 2024, 21 May 2025 and 2026 (retirement cap, gains exclusion, VAT limits).
 *
 * To add a year: put it first in RATES, save SARS's monthly PAYE table in ./sars, update this date and run the tests.
 */
export const SARS_CHECKED: IsoDate = '2026-12-31'

const payroll = { uif: 100, uifMonthlyCeiling: R(17_712), sdl: 100, sdlAnnualExempt: R(500_000) }
const interestExemption = { under65: R(23_800), from65: R(34_500) }

// 2025 and 2026 share every rate: the 2025 Budget left them all unchanged.
const unchanged: Omit<YearRates, 'year' | 'personalPeriod' | 'companyPeriod'> = {
  personal: {
    brackets: table([0, 0, 18], [237_100, 42_678, 26], [370_500, 77_362, 31], [512_800, 121_475, 36], [673_000, 179_147, 39], [857_900, 251_258, 41], [1_817_000, 644_489, 45]),
    rebates: { primary: R(17_235), secondary: R(9_444), tertiary: R(3_145) },
    medical: { main: R(364), first: R(364), extra: R(246) },
    interestExemption,
    retirement: { rate: 2750, cap: R(350_000) },
    gains: { exclusion: R(40_000), inclusion: 4000 },
  },
  business: {
    company: 2700, trust: 4500,
    sbc: table([0, 0, 0], [95_750, 0, 7], [365_000, 18_848, 21], [550_000, 57_698, 27]), sbcTurnoverLimit: R(20_000_000),
    turnover: table([0, 0, 0], [335_000, 0, 1], [500_000, 1_650, 2], [750_000, 6_650, 3]), turnoverLimit: R(1_000_000),
  },
  payroll, vat: { rate: 1500, compulsory: R(1_000_000), voluntary: R(50_000) },
}

export const RATES: YearRates[] = [
  {
    year: 2027, personalPeriod: '1 March 2026 to 28 February 2027', companyPeriod: 'years ending 1 April 2026 to 31 March 2027',
    personal: {
      brackets: table([0, 0, 18], [245_100, 44_118, 26], [383_100, 79_998, 31], [530_200, 125_599, 36], [695_800, 185_215, 39], [887_000, 259_783, 41], [1_878_600, 666_339, 45]),
      rebates: { primary: R(17_820), secondary: R(9_765), tertiary: R(3_249) },
      medical: { main: R(376), first: R(376), extra: R(254) },
      interestExemption,
      retirement: { rate: 2750, cap: R(430_000) },
      gains: { exclusion: R(50_000), inclusion: 4000 },
    },
    business: {
      company: 2700, trust: 4500,
      sbc: table([0, 0, 0], [99_000, 0, 7], [365_000, 18_620, 21], [550_000, 57_470, 27]), sbcTurnoverLimit: R(20_000_000),
      turnover: table([0, 0, 0], [600_000, 0, 1], [950_000, 3_500, 2], [1_400_000, 12_500, 3]), turnoverLimit: R(2_300_000),
    },
    payroll, vat: { rate: 1500, compulsory: R(2_300_000), voluntary: R(120_000) },
  },
  { year: 2026, personalPeriod: '1 March 2025 to 28 February 2026', companyPeriod: 'years ending 1 April 2025 to 31 March 2026', ...unchanged },
  { year: 2025, personalPeriod: '1 March 2024 to 28 February 2025', companyPeriod: 'years ending 1 April 2024 to 31 March 2025', ...unchanged },
]

export const LATEST = RATES[0]!
export const ratesFor = (year: number): YearRates => RATES.find((r) => r.year === year) ?? LATEST
export const hasRates = (year: number) => RATES.some((r) => r.year === year)
export const VAT_RATE = LATEST.vat.rate
