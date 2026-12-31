import type { Cents } from '../lib/money'
import type { IsoDate } from '../lib/dates'
import type { AgeGroup, Step } from '../tax/types'
import type { VatTreatment } from '../tax/engine'

export type ClientKind = 'individual' | 'sole_prop' | 'company' | 'sbc' | 'trust' | 'turnover'

export interface Client {
  id: string
  name: string
  kind: ClientKind
  contact: string
  email: string
  phone: string
  taxNumber: string
  vatNumber: string
  vatRegistered: boolean
  /** Month the financial year ends in, 1 to 12. */
  yearEnd: number
  age: AgeGroup
  notes: string
  archived: boolean
  createdAt: string
}

export interface Doc {
  id: string
  clientId: string
  title: string
  requestedOn: IsoDate
  dueOn: IsoDate | null
  receivedOn: IsoDate | null
  filePath: string | null
}

export type CategorySource = 'ai' | 'rule' | 'manual'

export interface Tx {
  id: string
  clientId: string
  date: IsoDate
  description: string
  type: 'income' | 'expense'
  /** Including VAT. A refund is negative. */
  amount: Cents
  vat: Cents
  treatment: VatTreatment
  category: string | null
  categorySource: CategorySource | null
  /** 0 to 100, only for AI and keyword suggestions. */
  confidence: number | null
  source: 'manual' | 'import' | 'receipt'
  /** Lines printed on a receipt. */
  items: { label: string; amount: Cents }[] | null
  filePath: string | null
  createdAt: string
}

export type ReturnType = 'ITR12' | 'ITR14' | 'ITR12T' | 'VAT201' | 'IRP6' | 'EMP201' | 'TT03'
export type ReturnStatus = 'missing_docs' | 'in_progress' | 'ready' | 'filed'

export interface TaxReturn {
  id: string
  clientId: string
  type: ReturnType
  period: string
  dueOn: IsoDate
  status: ReturnStatus
  /** Positive: to pay SARS. Negative: refund. */
  amount: Cents | null
  workings: Step[] | null
  readyOn: IsoDate | null
  filedOn: IsoDate | null
}

export interface Reconciliation {
  id: string
  clientId: string
  quarter: string
  opening: Cents
  statement: Cents
}

export interface Reminder {
  id: string
  clientId: string
  channel: 'whatsapp' | 'email' | 'copy'
  message: string
  sentAt: string
}

export interface Settings {
  minutesPerReceipt: number
  minutesPerCategory: number
  minutesPerReminder: number
  /** AI suggestions at or above this are applied. Below it, the accountant is asked. */
  aiThreshold: number
}

export const defaultSettings: Settings = { minutesPerReceipt: 4, minutesPerCategory: 1, minutesPerReminder: 5, aiThreshold: 80 }

export interface Profile {
  id: string
  fullName: string
  role: string
  firm: string
  email: string
  isOwner: boolean
  showExamples: boolean
  settings: Settings
}

export interface Dataset {
  clients: Client[]
  docs: Doc[]
  txs: Tx[]
  returns: TaxReturn[]
  reconciliations: Reconciliation[]
  reminders: Reminder[]
}

export const emptyDataset = (): Dataset => ({ clients: [], docs: [], txs: [], returns: [], reconciliations: [], reminders: [] })

export const kindLabels: Record<ClientKind, string> = {
  individual: 'Individual', sole_prop: 'Sole proprietor', company: 'Company', sbc: 'Small business corporation', trust: 'Trust', turnover: 'Turnover tax business',
}

export const returnLabels: Record<ReturnType, string> = {
  ITR12: 'Personal income tax', ITR14: 'Company income tax', ITR12T: 'Trust income tax', VAT201: 'VAT', IRP6: 'Provisional tax', EMP201: 'Monthly payroll', TT03: 'Turnover tax',
}

export const statusLabels: Record<ReturnStatus, string> = { missing_docs: 'Missing documents', in_progress: 'In progress', ready: 'Ready', filed: 'Filed' }
