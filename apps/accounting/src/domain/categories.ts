import type { VatTreatment } from '../tax/engine'

export interface Category {
  name: string
  type: 'income' | 'expense'
  /** Usual VAT treatment when the client is registered. The accountant can change it per item. */
  vat: VatTreatment
  /** False for money that moves but does not change profit, such as tax payments. */
  affectsProfit: boolean
  capital?: boolean
}

const cat = (name: string, type: 'income' | 'expense', vat: VatTreatment, affectsProfit = true, capital = false): Category => ({ name, type, vat, affectsProfit, capital })

export const CATEGORIES: Category[] = [
  cat('Sales', 'income', 'standard'),
  cat('Interest received', 'income', 'exempt'),
  cat('Other income', 'income', 'standard'),
  cat('Owner money in', 'income', 'none', false),
  cat('Salaries', 'expense', 'none'),
  cat('Rent', 'expense', 'standard'),
  cat('Utilities', 'expense', 'standard'),
  cat('Office supplies', 'expense', 'standard'),
  cat('Stock', 'expense', 'standard'),
  cat('Fuel', 'expense', 'zero'),
  cat('Travel', 'expense', 'none'),
  cat('Phone and internet', 'expense', 'standard'),
  cat('Software', 'expense', 'standard'),
  cat('Bank charges', 'expense', 'standard'),
  cat('Insurance', 'expense', 'standard'),
  cat('Advertising', 'expense', 'standard'),
  cat('Professional fees', 'expense', 'standard'),
  cat('Repairs', 'expense', 'standard'),
  cat('Entertainment', 'expense', 'none'),
  cat('Equipment', 'expense', 'standard', false, true),
  cat('Tax payments', 'expense', 'none', false),
  cat('Loan repayments', 'expense', 'none', false),
  cat('Owner drawings', 'expense', 'none', false),
  cat('Other expenses', 'expense', 'standard'),
]

const byName = new Map(CATEGORIES.map((c) => [c.name, c]))
export const categoryInfo = (name: string | null) => (name ? byName.get(name) : undefined)
export const categoriesFor = (type: 'income' | 'expense') => CATEGORIES.filter((c) => c.type === type)

// Whole words only, so "BP" does not match inside another word.
const RULES: [string, string][] = [
  ['Utilities', 'eskom|city power|municipality|municipal|prepaid electricity|water and lights|rates and taxes|city of (cape town|joburg|johannesburg|tshwane|ekurhuleni)|ethekwini'],
  ['Phone and internet', 'vodacom|mtn|telkom|cell c|rain|afrihost|vumatel|openserve|webafrica|axxess|airtime|fibre'],
  ['Fuel', 'engen|sasol|shell|bp|caltex|totalenergies|astron|petrol|diesel|fuel'],
  ['Travel', 'uber|bolt|flysafair|airlink|lift airline|avis|europcar|gautrain|sanral|e-?toll|parking|hotel|guest ?house'],
  ['Insurance', 'santam|outsurance|hollard|discovery insure|momentum insure|king price|old mutual insure|miway|insurance'],
  ['Bank charges', 'bank (charge|charges|fee|fees)|service fee|monthly account fee|card machine|yoco fee|merchant fee|admin fee'],
  ['Software', 'microsoft|google (workspace|cloud)|adobe|xero|sage|quickbooks|canva|dropbox|zoom|slack|openai|anthropic|github|billsnap'],
  ['Office supplies', 'waltons|takealot|pna|stationery|toner|printer paper|a4 paper|office supply|office supplies|cna'],
  ['Stock', 'makro|massmart|wholesale|wholesaler|supplier stock|stock purchase'],
  ['Repairs', 'builders warehouse|builders express|leroy merlin|cashbuild|plumber|electrician|repair|repairs|maintenance'],
  ['Advertising', 'facebook ads|meta ads|google ads|facebk|advertising|signage|flyers|billboard'],
  ['Professional fees', 'attorney|attorneys|legal fee|legal fees|audit fee|audit fees|consulting|consultant|bookkeeping'],
  ['Entertainment', 'restaurant|spur|nandos|steers|mugg and bean|wimpy|coffee|catering|mr d|uber eats'],
  ['Tax payments', 'sars|provisional tax|paye|vat payment|efiling'],
  ['Salaries', 'salary|salaries|wages|payroll'],
  ['Rent', 'rent|rental|lease|office space'],
  ['Loan repayments', 'loan repayment|loan instalment|instalment|vehicle finance|wesbank|mfc'],
  ['Owner drawings', 'drawings|owner withdrawal'],
  ['Equipment', 'laptop|computer purchase|machinery|incredible connection|office furniture'],
]
const compiled = RULES.map(([category, words]) => ({ category, re: new RegExp(`(^|[^a-z0-9])(${words})(?![a-z0-9])`, 'i') }))
const INCOME_RULES = [
  { category: 'Interest received', re: /interest/i },
  { category: 'Owner money in', re: /owner (loan|deposit)|capital introduced/i },
  { category: 'Sales', re: /invoice|inv[ -]?\d|sales|payment received|yoco|payfast|ozow|snapscan/i },
]

export interface Suggestion { category: string; confidence: number }

/** Works without AI. Two different matches means it is not sure, so confidence drops. */
export function suggestByRule(description: string, type: 'income' | 'expense'): Suggestion | null {
  const text = description.replace(/['\u2019]/g, '').replace(/[*_/]+/g, ' ')
  const hits = (type === 'income' ? INCOME_RULES : compiled).filter((r) => r.re.test(text))
  if (!hits.length) return null
  return { category: hits[0]!.category, confidence: hits.length === 1 ? 90 : 60 }
}
