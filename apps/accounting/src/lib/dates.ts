// Dates are plain "YYYY-MM-DD" text, so a day never shifts because of a time zone.

export type IsoDate = string

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

const zaDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Johannesburg', year: 'numeric', month: '2-digit', day: '2-digit' })
const zaHour = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Johannesburg', hour: '2-digit', hour12: false })

export const dateZA = (at: Date): IsoDate => zaDate.format(at)
export const todayZA = (): IsoDate => dateZA(new Date())

export function greeting(at = new Date()): string {
  const h = Number(zaHour.format(at)) % 24
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'
}

const pad = (n: number) => String(n).padStart(2, '0')
export const iso = (y: number, m: number, d: number): IsoDate => `${y}-${pad(m)}-${pad(d)}`
export const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate()

function parts(date: IsoDate): [number, number, number] {
  return [Number(date.slice(0, 4)), Number(date.slice(5, 7)), Number(date.slice(8, 10))]
}

export function isDate(text: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false
  const [y, m, d] = parts(text)
  return y >= 1900 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= daysInMonth(y, m)
}

const utc = (date: IsoDate) => { const [y, m, d] = parts(date); return Date.UTC(y, m - 1, d) }

export function addDays(date: IsoDate, n: number): IsoDate {
  return new Date(utc(date) + n * 86_400_000).toISOString().slice(0, 10)
}

export function addMonths(date: IsoDate, n: number): IsoDate {
  const [y, m, d] = parts(date)
  const index = y * 12 + (m - 1) + n
  const ny = Math.floor(index / 12)
  const nm = (index % 12) + 1
  return iso(ny, nm, Math.min(d, daysInMonth(ny, nm)))
}

export const daysBetween = (from: IsoDate, to: IsoDate) => Math.round((utc(to) - utc(from)) / 86_400_000)
export const monthOf = (date: IsoDate) => date.slice(0, 7)
export const monthStart = (date: IsoDate) => `${monthOf(date)}-01`
export function monthEnd(date: IsoDate): IsoDate {
  const [y, m] = parts(date)
  return iso(y, m, daysInMonth(y, m))
}

export const quarterOf = (date: IsoDate) => `${date.slice(0, 4)}-Q${Math.ceil(Number(date.slice(5, 7)) / 3)}`

export function quarterRange(quarter: string): { from: IsoDate; to: IsoDate } {
  const y = Number(quarter.slice(0, 4))
  const q = Number(quarter.slice(6))
  return { from: iso(y, q * 3 - 2, 1), to: iso(y, q * 3, daysInMonth(y, q * 3)) }
}

export function quarterLabel(quarter: string): string {
  const { from, to } = quarterRange(quarter)
  return `${MONTHS[Number(from.slice(5, 7)) - 1]} to ${MONTHS[Number(to.slice(5, 7)) - 1]} ${quarter.slice(0, 4)}`
}

/** The last weekday of the month. Public holidays are not included. */
export function lastWeekday(date: IsoDate): IsoDate {
  let d = monthEnd(date)
  while ([0, 6].includes(new Date(utc(d)).getUTCDay())) d = addDays(d, -1)
  return d
}

export function formatDate(date: IsoDate | null | undefined): string {
  if (!date) return ''
  const [y, m, d] = parts(date)
  return `${d} ${MONTHS[m - 1]} ${y}`
}

export const monthShort = (month: string) => MONTHS[Number(month.slice(5, 7)) - 1]!
export const monthLong = (month: string) => MONTHS_LONG[Number(month.slice(5, 7)) - 1]!

/** South African personal tax years run from 1 March and are named after the year they end in. */
export function taxYearOf(date: IsoDate): number {
  const [y, m] = parts(date)
  return m <= 2 ? y : y + 1
}

export const taxYearRange = (year: number) => ({ from: iso(year - 1, 3, 1), to: iso(year, 2, daysInMonth(year, 2)) })

/** Reads dates as South African banks write them. Day comes before month. */
export function parseDate(text: string): IsoDate | null {
  const s = text.trim()
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T ].*)?$/) ?? s.match(/^(\d{4})(\d{2})(\d{2})$/)
  if (m) return check(Number(m[1]), Number(m[2]), Number(m[3]))
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})$/)
  if (m) return check(year(m[3]!), Number(m[2]), Number(m[1]))
  m = s.match(/^(\d{1,2})[ -]([A-Za-z]{3,9})[ -](\d{4}|\d{2})$/)
  if (m) {
    const month = MONTHS.findIndex((x) => m![2]!.toLowerCase().startsWith(x.toLowerCase()))
    return month < 0 ? null : check(year(m[3]!), month + 1, Number(m[1]))
  }
  return null
}

const year = (s: string) => (s.length === 2 ? 2000 + Number(s) : Number(s))
function check(y: number, m: number, d: number): IsoDate | null {
  const date = iso(y, m, d)
  return isDate(date) ? date : null
}
