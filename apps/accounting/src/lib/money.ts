// Money is always a whole number of cents. Rates are whole basis points (15% = 1500).

export type Cents = number
export type Bps = number

/** R100 billion. Anything bigger is a typing mistake, not money. */
const MAX_CENTS = 1e13

/**
 * Reads an amount the way people and banks write it: "R 1 234,56", "1,234.56",
 * "(50.00)", "50.00-", "120.50 Dr". Returns null when it is not clearly an amount.
 */
export function parseMoney(input: string | number | null | undefined): Cents | null {
  if (input === null || input === undefined) return null
  let s = String(input).trim().replace(/[\u00a0\u202f\u2009]/g, ' ').replace(/\u2212/g, '-')
  if (!s) return null

  let negative = false
  if (/^\(.*\)$/.test(s)) {
    negative = true
    s = s.slice(1, -1).trim()
  }
  const drcr = s.match(/\s*(dr|cr)\.?$/i)
  if (drcr) {
    if (drcr[1]!.toLowerCase() === 'dr') negative = !negative
    s = s.slice(0, drcr.index).trim()
  }
  if (/^[+-]/.test(s)) {
    if (s[0] === '-') negative = !negative
    s = s.slice(1).trim()
  }
  s = s.replace(/^(zar|r)\s*/i, '')
  if (/^[+-]/.test(s)) {
    if (s[0] === '-') negative = !negative
    s = s.slice(1).trim()
  }
  if (/-$/.test(s)) {
    negative = !negative
    s = s.slice(0, -1).trim()
  }
  if (!/^[\d.,' ]+$/.test(s) || !/\d/.test(s)) return null

  const digits = splitDecimal(s)
  if (!digits) return null
  const cents = Number(digits.whole) * 100 + Number(digits.fraction.padEnd(2, '0'))
  if (!Number.isSafeInteger(cents) || cents > MAX_CENTS) return null
  return negative && cents !== 0 ? -cents : cents
}

function splitDecimal(s: string): { whole: string; fraction: string } | null {
  const decimal = s.match(/^(.*?)[.,](\d{1,2})$/)
  if (decimal) {
    const wholePart = decimal[1]!
    const mark = s[wholePart.length]!
    // "1.234.56" or "1,234,56": the same mark cannot be both.
    if (wholePart.includes(mark)) return null
    const whole = ungroup(wholePart || '0')
    return whole === null ? null : { whole, fraction: decimal[2]! }
  }
  // "1.234" could be R1.23 or R1 234. Too risky to guess.
  if (/^\d{1,3}\.\d{3}$/.test(s)) return null
  const whole = ungroup(s)
  return whole === null ? null : { whole, fraction: '' }
}

function ungroup(s: string): string | null {
  if (/^\d+$/.test(s)) return s
  const mark = s.match(/[., ']/)?.[0]
  if (!mark) return null
  const groups = s.split(mark)
  const [first, ...rest] = groups
  if (!first || !/^\d{1,3}$/.test(first) || (first === '0' && rest.length > 0)) return null
  if (!rest.every((g) => /^\d{3}$/.test(g))) return null
  return groups.join('')
}

const grouped = new Intl.NumberFormat('en-US')

export function formatMoney(cents: Cents, opts: { whole?: boolean } = {}): string {
  const sign = cents < 0 ? '-' : ''
  const abs = Math.abs(cents)
  if (opts.whole) {
    const rand = Math.round(abs / 100)
    return `${rand === 0 ? '' : sign}R${grouped.format(rand)}`
  }
  return `${sign}R${grouped.format(Math.floor(abs / 100))}.${String(abs % 100).padStart(2, '0')}`
}

/** For form fields: 123456 becomes "1234.56". */
export function moneyInput(cents: Cents): string {
  const abs = Math.abs(cents)
  const text = `${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`
  return cents < 0 ? `-${text}` : text
}

/** amount x numerator / denominator, rounded to the nearest cent, halves away from zero. */
export function mulDiv(amount: Cents, numerator: number, denominator: number): Cents {
  const n = BigInt(amount) * BigInt(numerator)
  const d = BigInt(denominator)
  const abs = n < 0n ? -n : n
  const rounded = (abs * 2n + d) / (d * 2n)
  return Number(n < 0n ? -rounded : rounded)
}

export function applyRate(amount: Cents, rate: Bps): Cents {
  return mulDiv(amount, rate, 10_000)
}

export function sum(values: Iterable<number>): number {
  let total = 0
  for (const v of values) total += v
  return total
}

export function formatPercent(bps: Bps): string {
  const pct = bps / 100
  return `${Number.isInteger(pct) ? pct : pct.toFixed(pct * 10 === Math.round(pct * 10) ? 1 : 2)}%`
}
