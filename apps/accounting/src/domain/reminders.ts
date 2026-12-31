import { formatDate, type IsoDate } from '../lib/dates'
import { waNumber } from '../lib/phone'
import type { Client, Dataset } from './types'

export function joinList(items: string[]): string {
  return items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`
}

/** The message used when AI is off, and the starting point the accountant can edit. */
export function standardMessage(client: Client, titles: string[], due: IsoDate | null, sender: string, today: IsoDate): string {
  const first = client.contact.trim().split(/\s+/)[0] || client.name
  const when = !due ? 'as soon as you can' : due < today ? `as soon as you can, as they were due on ${formatDate(due)}` : `by ${formatDate(due)}`
  return `Hi ${first}, we still need ${joinList(titles)} for ${client.name}. Please send ${titles.length === 1 ? 'it' : 'them'} ${when}. A photo or PDF is fine. Thank you, ${sender}`
}

export const whatsappLink = (phone: string, message: string) => {
  const n = waNumber(phone)
  return n && `https://wa.me/${n}?text=${encodeURIComponent(message)}`
}

export const isEmail = (text: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)
export const emailLink = (email: string, subject: string, message: string) =>
  isEmail(email) ? `mailto:${encodeURIComponent(email).replace('%40', '@')}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(message)}` : null

export const openDocs = (data: Dataset, clientId: string) => data.docs.filter((d) => d.clientId === clientId && !d.receivedOn)
