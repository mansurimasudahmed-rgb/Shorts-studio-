import Anthropic from '@anthropic-ai/sdk'
import { describe, expect, it, vi } from 'vitest'
import { categoriesFor } from '../../../src/domain/categories'
import { AiError, AiRequest, EXPENSE, explain, INCOME, run } from './core'

const fake = (reply: unknown) => {
  const parse = vi.fn(async (_: any) => { if (reply instanceof Error) throw reply; return reply })
  return { parse, client: { beta: { messages: { parse } } } as unknown as Anthropic }
}
const ok = (parsed_output: unknown) => ({ stop_reason: 'end_turn', parsed_output })
const receipt: AiRequest = { action: 'receipt', mediaType: 'image/jpeg', data: 'A'.repeat(200) }
const answer = { is_receipt: true, supplier: 'Metro', vat_number: '', date: '2026-12-01', total: '11750.00', vat: '', items: [{ label: 'Toner', amount: '7400.00' }], category: 'Office supplies', confidence: 140 }
const items = [{ id: 'a', description: 'Sale', type: 'income' as const, rand: '5.00' }, { id: 'b', description: 'Eskom', type: 'expense' as const, rand: '5.00' }]
const problem = (reply: unknown, r: AiRequest = receipt) => run({ client: fake(reply).client, model: 'm' }, r).then(() => 'none', (e) => (e as AiError).problem)

it('uses the same categories as the app', () => {
  expect(categoriesFor('income').map((c) => c.name)).toEqual([...INCOME])
  expect(categoriesFor('expense').map((c) => c.name)).toEqual([...EXPENSE])
})

describe('receipts', () => {
  it('sends the picture and returns what was printed', async () => {
    const f = fake(ok(answer))
    expect(await run({ client: f.client, model: 'm' }, receipt)).toMatchObject({ total: '11750.00', confidence: 100 })
    const sent = f.parse.mock.calls[0]![0]
    expect(sent.messages[0].content[0]).toMatchObject({ type: 'image', source: { media_type: 'image/jpeg' } })
    expect(sent).toMatchObject({ model: 'm', fallbacks: 'default', output_config: { effort: 'medium' } })
  })
  it('sends a PDF as a document', async () => {
    const f = fake(ok(answer))
    await run({ client: f.client, model: 'm' }, { ...receipt, mediaType: 'application/pdf' } as AiRequest)
    expect(f.parse.mock.calls[0]![0].messages[0].content[0].type).toBe('document')
  })
  it('refuses things that are not receipts', async () => expect(await problem(ok({ ...answer, is_receipt: false }))).toBe('unreadable'))
  it.each(['refusal', 'max_tokens', 'schema_enforcement_failed'])('uses nothing from a %s answer', async (stop_reason) => expect(await problem({ stop_reason, parsed_output: answer })).toBe('unreadable'))
  it('handles an answer that is not valid', async () => {
    expect(await problem({ stop_reason: 'end_turn', parsed_output: null })).toBe('unreadable')
    expect(await problem(new SyntaxError('Unexpected end of JSON input'))).toBe('unreadable')
  })
})

describe('categories', () => {
  const req: AiRequest = { action: 'categorize', items }
  it('matches answers to items and drops anything odd', async () => {
    const f = fake(ok({ results: [{ n: 1, category: 'Sales', confidence: 95 }, { n: 2, category: 'Sales', confidence: 95 }, { n: 2, category: 'Utilities', confidence: -4 }, { n: 2, category: 'Rent', confidence: 9 }, { n: 7, category: 'Rent', confidence: 9 }] }))
    expect(await run({ client: f.client, model: 'm' }, req)).toEqual({ results: [{ id: 'a', category: 'Sales', confidence: 95 }, { id: 'b', category: 'Utilities', confidence: 0 }] })
  })
})

it('writes reminders and refuses an empty one', async () => {
  const req: AiRequest = { action: 'reminder', client: 'Sky', contact: 'Jo', titles: ['x'], due: '', daysLate: 0, timesReminded: 0, sender: 'Adeel' }
  expect(await run({ client: fake(ok({ message: ' Hi Jo ' })).client, model: 'm' }, req)).toEqual({ message: 'Hi Jo' })
  expect(await problem(ok({ message: ' ' }), req)).toBe('unreadable')
})

it('refuses bad requests before any money is spent', () => {
  for (const bad of [null, {}, { action: 'tax' }, { ...receipt, mediaType: 'text/html' }, { ...receipt, data: 'data:image/png;base64,' + 'A'.repeat(200) }, { action: 'categorize', items: [] }, { action: 'categorize', items: Array(41).fill(items[0]) }]) {
    expect(AiRequest.safeParse(bad).success).toBe(false)
  }
})

it('explains failures in plain words', () => {
  const make = (status: number, message = 'x') => Anthropic.APIError.generate(status, { type: 'error', error: { type: 'x', message } }, message, new Headers())
  expect(explain(make(401)).problem).toBe('ai_off')
  expect(explain(make(404)).problem).toBe('ai_off')
  expect(explain(make(429)).problem).toBe('busy')
  expect(explain(make(529)).problem).toBe('busy')
  expect(explain(make(400)).problem).toBe('unreadable')
  expect(explain(make(400, 'Your credit balance is too low')).problem).toBe('ai_off')
  expect(explain(new Anthropic.APIConnectionTimeoutError()).problem).toBe('busy')
})
