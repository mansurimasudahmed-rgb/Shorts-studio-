import { Plain } from './errors'
import { useApp } from './store'
import { callFunction } from './supabase'

export interface AiReceipt {
  supplier: string
  vat_number: string
  date: string
  total: string
  vat: string
  items: { label: string; amount: string }[]
  category: string
  confidence: number
}

const signedIn = () => { if (useApp.getState().guest) throw new Plain('AI needs a login. Sign in to use it.') }
let status: Promise<boolean> | null = null
let statusFor = ''

/** Whether the owner has switched AI on. Asked once per sign-in. */
export function aiReady(): Promise<boolean> {
  const { guest, profile } = useApp.getState()
  if (guest || !profile) return Promise.resolve(false)
  if (!status || statusFor !== profile.id) {
    statusFor = profile.id
    status = callFunction<{ on: boolean }>('ai', { action: 'status' }).then((r) => r.on, () => { status = null; return false })
  }
  return status
}

export async function readReceipt(mediaType: string, data: string): Promise<AiReceipt> {
  signedIn()
  return callFunction('ai', { action: 'receipt', mediaType, data })
}

export async function categorize(items: { id: string; description: string; type: 'income' | 'expense'; rand: string }[]) {
  signedIn()
  return (await callFunction<{ results: { id: string; category: string; confidence: number }[] }>('ai', { action: 'categorize', items })).results
}

export async function writeReminder(facts: { client: string; contact: string; titles: string[]; due: string; daysLate: number; timesReminded: number; sender: string }) {
  signedIn()
  return (await callFunction<{ message: string }>('ai', { action: 'reminder', ...facts })).message
}
