import { describe, expect, it } from 'vitest'
import { formatMoney } from '../lib/money'
import { checkReceipt, defaultVat, findDuplicate, profitFor, reconcile, reconciledClients, vatFor, type Receipt } from './books'
import { categoriesFor, CATEGORIES, suggestByRule } from './categories'
import { attention, chaseList, dashboard, docsByMonth, docYears, lastMonths, notices } from './dashboard'
import { buildExample } from './examples'
import { emailLink, joinList, standardMessage, whatsappLink } from './reminders'
import { defaultSettings, emptyDataset, type Client, type Dataset, type Doc, type Tx } from './types'

const today = '2026-12-15'
const client = (id: string, x: Partial<Client> = {}): Client => ({
  id, name: `Client ${id}`, kind: 'company', contact: 'Sam Lee', email: 'sam@shop.example', phone: '082 123 4567', taxNumber: '', vatNumber: '', vatRegistered: true, yearEnd: 2, age: 'under65', notes: '', archived: false, createdAt: '2026-01-01T10:00:00Z', ...x,
})
let n = 0
const doc = (clientId: string, x: Partial<Doc> = {}): Doc => ({ id: `d${++n}`, clientId, title: 'Bank statement', requestedOn: '2026-12-10', dueOn: null, receivedOn: null, filePath: null, ...x })
const tx = (clientId: string, x: Partial<Tx> = {}): Tx => ({
  id: `t${++n}`, clientId, date: '2026-12-10', description: 'x', type: 'expense', amount: 11_500, vat: 0, treatment: 'none', category: 'Rent', categorySource: 'manual', confidence: null, source: 'manual', items: null, filePath: null, createdAt: '2026-12-10T10:00:00Z', ...x,
})
const set = (x: Partial<Dataset>): Dataset => ({ ...emptyDataset(), ...x })
const view = (d: Dataset) => dashboard(d, defaultSettings, today)

describe('empty practice', () => {
  it('shows zeros, never NaN', () => {
    const v = view(emptyDataset())
    expect(JSON.stringify(v)).not.toMatch(/NaN|Infinity/)
    expect(v).toMatchObject({ docsTotal: 0, docsChange: null, aiCount: 0, aiShare: 0, returnsReady: 0, hoursSaved: 0, reconciled: { done: 0, of: 0, share: 0 }, chase: [], lastReceipt: null })
    expect(v.expenses.rows).toEqual([])
    expect(notices(emptyDataset(), today)).toEqual([])
  })
})

describe('documents', () => {
  it('counts received documents by month and compares the same days', () => {
    const d = set({
      clients: [client('a')],
      docs: [doc('a', { receivedOn: '2026-12-01' }), doc('a', { receivedOn: '2026-12-15' }), doc('a', { receivedOn: '2026-12-02' }), doc('a', { receivedOn: '2026-11-03' }), doc('a', { receivedOn: '2026-11-04' }), doc('a', { receivedOn: '2026-11-20' }), doc('a'), doc('a', { receivedOn: '2024-05-05' })],
    })
    const v = view(d)
    expect(v.docsTotal).toBe(6)
    expect(v.docsChange).toBe(50)
    expect(docsByMonth(d, lastMonths(today, 2))).toEqual([{ month: '2026-11', value: 3 }, { month: '2026-12', value: 3 }])
    expect(docYears(d, today)).toEqual([2026, 2024])
  })
  it('has nothing to compare with after an empty month', () => expect(view(set({ clients: [client('a')], docs: [doc('a', { receivedOn: '2026-12-01' })] })).docsChange).toBeNull())
  it('crosses the year end', () => expect(lastMonths('2027-01-31', 3)).toEqual(['2026-11', '2026-12', '2027-01']))
})

describe('chasing', () => {
  it('sorts clients by urgency and explains each one', () => {
    const d = set({
      clients: ['a', 'b', 'c', 'd', 'e', 'f'].map((i) => client(i, { archived: i === 'f' })),
      docs: [doc('a', { receivedOn: '2026-12-14' }), doc('b', { requestedOn: '2026-12-14' }), doc('b', { requestedOn: '2026-12-14' }), doc('c', { requestedOn: '2026-12-01' }), doc('d', { dueOn: '2026-12-10' }), doc('f')],
      reminders: [{ id: 'r', clientId: 'c', channel: 'copy', message: '', sentAt: '2026-12-13T10:00:00Z' }],
    })
    expect(chaseList(d, today).map((c) => [c.client.id, c.state, c.missing, c.days])).toEqual([['d', 'overdue', 1, 5], ['b', 'missing', 2, 1], ['c', 'reminded', 1, 2], ['a', 'done', 0, 1]])
    expect(view(d).toChase).toBe(3)
  })
  it('asks again when something new was requested after the last reminder', () => {
    const d = set({ clients: [client('a')], docs: [doc('a', { requestedOn: '2026-12-14' })], reminders: [{ id: 'r', clientId: 'a', channel: 'copy', message: '', sentAt: '2026-12-10T10:00:00Z' }] })
    expect(chaseList(d, today)[0]!.state).toBe('missing')
  })
  it('writes a message and correct links', () => {
    const c = client('a', { name: 'Sky Motors' })
    expect(joinList(['a', 'b', 'c'])).toBe('a, b and c')
    expect(standardMessage(c, ['the bank statement'], '2026-12-20', 'Adeel', today)).toBe('Hi Sam, we still need the bank statement for Sky Motors. Please send it by 20 Dec 2026. A photo or PDF is fine. Thank you, Adeel')
    expect(standardMessage({ ...c, contact: '' }, ['x'], null, 'Adeel', today)).toMatch(/^Hi Sky Motors, /)
    expect(whatsappLink('082 123 4567', 'a & b?')).toBe('https://wa.me/27821234567?text=a%20%26%20b%3F')
    expect(whatsappLink('123', 'x')).toBeNull()
    expect(emailLink('sam@shop.example', 'Docs', 'a\nb')).toBe('mailto:sam@shop.example?subject=Docs&body=a%0Ab')
    expect(emailLink('nope', 'x', 'y')).toBeNull()
  })
})

describe('AI, hours and expenses', () => {
  it('counts only what AI did', () => {
    const v = view(set({ clients: [client('a')], txs: [tx('a', { categorySource: 'ai' }), tx('a', { categorySource: 'rule' }), tx('a'), tx('a', { category: null, categorySource: null }), tx('a', { categorySource: 'ai', createdAt: '2024-01-01T10:00:00Z' })] }))
    expect([v.aiCount, v.aiShare]).toEqual([1, 2500])
  })
  it('adds up the hours from the settings', () => {
    const v = view(set({ clients: [client('a')], txs: [tx('a', { source: 'receipt', categorySource: 'ai' })], reminders: [{ id: 'r', clientId: 'a', channel: 'copy', message: '', sentAt: '2026-12-13T10:00:00Z' }] }))
    expect(v.hoursSaved).toBeCloseTo(10 / 60)
    expect(v.hoursByMonth.at(-1)!.value).toBe(v.hoursSaved)
  })
  it('shows expenses without VAT, and the shares cover everything', () => {
    const v = view(set({ clients: [client('a')], txs: ['Rent', 'Fuel', 'Stock', 'Travel', 'Software', null].map((category, i) => tx('a', { category, amount: 11_500 * (i + 1), vat: 1_500 * (i + 1) })) }))
    expect(v.expenses.total).toBe(210_000)
    expect(v.expenses.rows.map((r) => r.name)).toEqual(['Not categorized', 'Software', 'Travel', 'Stock', 'Everything else'])
    expect(v.expenses.rows.reduce((t, r) => t + r.amount, 0)).toBe(210_000)
  })
  it('falls back to the last month that has expenses', () => expect(view(set({ clients: [client('a')], txs: [tx('a', { date: '2026-10-02' })] })).expenses.month).toBe('2026-10'))
})

describe('books', () => {
  const txs = [tx('a', { type: 'income', amount: 100_000 }), tx('a', { amount: 30_001 }), tx('a', { date: '2026-09-30', amount: 5 }), tx('b', { amount: 7 })]
  const rec = (statement: number) => set({ clients: [client('a'), client('b')], txs, reconciliations: [{ id: 'r', clientId: 'a', quarter: '2026-Q4', opening: 50_000, statement }] })
  it('is done only when it agrees to the cent', () => {
    expect(reconcile(rec(119_999), 'a', '2026-Q4')).toMatchObject({ moneyIn: 100_000, moneyOut: 30_001, closing: 119_999, difference: 0, done: true })
    expect(reconcile(rec(120_000), 'a', '2026-Q4')).toMatchObject({ difference: 1, done: false })
    expect([...reconciledClients(rec(119_999), '2026-Q4')]).toEqual(['a'])
    expect([...reconciledClients(rec(120_000), '2026-Q4')]).toEqual([])
    expect(view(rec(119_999)).reconciled).toEqual({ done: 1, of: 2, share: 5000 })
  })
  it('opens again when a transaction is added later', () => {
    const d = rec(119_999)
    d.txs = [...txs, tx('a', { amount: 1 })]
    expect(reconcile(d, 'a', '2026-Q4').done).toBe(false)
    expect(reconciledClients(d, '2026-Q4').size).toBe(0)
  })
  it('leaves VAT and drawings out of profit', () => {
    const d = set({ clients: [client('a')], txs: [tx('a', { type: 'income', category: 'Sales', amount: 115_000, vat: 15_000, treatment: 'standard' }), tx('a', { amount: 23_000, vat: 3_000, treatment: 'standard' }), tx('a', { category: 'Owner drawings', amount: 9_999 }), tx('a', { category: 'Equipment', amount: 11_500, vat: 1_500, treatment: 'standard' })] })
    expect(profitFor(d, 'a', '2026-12-01', '2026-12-31')).toEqual({ income: 100_000, expenses: 20_000, profit: 80_000, uncategorized: 0, count: 4 })
    expect(vatFor(d, 'a', '2026-12-01', '2026-12-31')).toMatchObject({ field4: 15_000, field14: 1_500, field15: 3_000, due: 10_500 })
  })
  it('only gives VAT to registered clients', () => {
    expect(defaultVat(client('a'), 'Rent', 11_500, 1500)).toEqual({ treatment: 'standard', vat: 1_500 })
    expect(defaultVat(client('a', { vatRegistered: false }), 'Rent', 11_500, 1500)).toEqual({ treatment: 'none', vat: 0 })
    expect(defaultVat(client('a'), 'Fuel', 11_500, 1500)).toEqual({ treatment: 'zero', vat: 0 })
  })
  it('spots a likely duplicate', () => {
    const d = set({ txs: [tx('a', { id: 'x' })] })
    expect(findDuplicate(d, d.txs[0]!)?.id).toBe('x')
    expect(findDuplicate(d, d.txs[0]!, 'x')).toBeUndefined()
  })
})

describe('receipts', () => {
  const base: Receipt = { supplier: 'Metro Office Supply', vatNumber: '4123456789', date: '2026-12-01', total: 1_175_000, vat: 0, items: [] }
  const check = (x: Partial<Receipt>) => checkReceipt({ ...base, ...x }, today, 1500, formatMoney).map((i) => i.text)
  it("catches the photo's receipt", () => {
    expect(check({ items: [{ label: 'A4 paper x5', amount: 325_000 }, { label: 'Toner', amount: 740_000 }] })).toEqual(['The items add up to R10,650.00, but the total says R11,750.00. The difference is R1,100.00.'])
  })
  it('accepts items before or after VAT', () => {
    expect(check({ total: 11_500, vat: 1_500, items: [{ label: 'a', amount: 10_000 }] })).toEqual([])
    expect(check({ total: 11_500, vat: 1_500, items: [{ label: 'a', amount: 11_500 }] })).toEqual([])
  })
  it('checks VAT, dates and missing parts', () => {
    expect(check({ total: 11_500, vat: 1_502 })).toEqual([])
    expect(check({ total: 11_500, vat: 1_600 })[0]).toMatch(/more than 15%/)
    expect(check({ vat: 100, vatNumber: '123' })[0]).toMatch(/VAT number/)
    expect(check({ date: '2027-01-01' })[0]).toMatch(/future/)
    expect(check({ date: null, total: null, supplier: ' ' })).toHaveLength(3)
  })
})

describe('keyword categories', () => {
  it.each([['ESKOM PREPAID 0921', 'Utilities'], ['VODACOM*CONTRACT', 'Phone and internet'], ['BP Oasis Midrand', 'Fuel'], ['SARS-EFILING PAYE', 'Tax payments'], ["Builders Warehouse", 'Repairs'], ['NANDO\u2019S ROSEBANK', 'Entertainment']])(
    '%s', (t, c) => expect(suggestByRule(t, 'expense')).toMatchObject({ category: c }))
  it('does not match inside words, and is unsure when two rules match', () => {
    expect(suggestByRule('ABPLUMB PTY', 'expense')).toBeNull()
    expect(suggestByRule('Train ticket', 'expense')).toBeNull()
    expect(suggestByRule('Uber Eats lunch', 'expense')!.confidence).toBe(60)
    expect(suggestByRule('Invoice 1044', 'income')).toEqual({ category: 'Sales', confidence: 90 })
  })
  it('only ever suggests categories that exist', () => {
    expect(new Set(CATEGORIES.map((c) => c.name)).size).toBe(CATEGORIES.length)
    expect(categoriesFor('income').length + categoriesFor('expense').length).toBe(CATEGORIES.length)
  })
})

describe('the example practice', () => {
  it.each(['2026-12-31', '2027-01-01', '2027-03-31', '2028-02-29'])('looks right on %s', (day) => {
    const d = buildExample(day)
    const v = dashboard(d, defaultSettings, day)
    expect(v).toMatchObject({ docsTotal: 2418, returnsReady: 38, toChase: 7, reconciled: { done: 46, of: 50, share: 9200 } })
    expect(v.lastReceipt).toMatchObject({ description: 'Metro Office Supply', category: 'Office supplies', confidence: 98 })
    expect(v.aiShare).toBeGreaterThan(7500)
    expect(attention(d, day).length).toBe(3)
    const ids = [...d.clients, ...d.docs, ...d.txs, ...d.returns, ...d.reconciliations, ...d.reminders].map((x) => x.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(d.txs.every((t) => t.date <= day && Number.isInteger(t.amount) && Number.isInteger(t.vat))).toBe(true)
  })
  it('is quick to work out', () => {
    const d = buildExample(today)
    const t = performance.now()
    for (let i = 0; i < 10; i++) dashboard(d, defaultSettings, today)
    expect((performance.now() - t) / 10).toBeLessThan(60)
  })
})
