import { describe, expect, it } from 'vitest'
import { matches } from './search'

describe('matches', () => {
  it('finds words in any order and any case', () => {
    expect(matches('vat201 KAROO', 'Karoo Coffee Roasters', 'VAT201')).toBe(true)
    expect(matches('  082 123 ', '082 123 4567')).toBe(true)
  })
  it('needs every word', () => expect(matches('karoo sky', 'Karoo Coffee Roasters')).toBe(false))
  it('shows everything when nothing is typed', () => expect(matches('', 'x', undefined)).toBe(true))
})
