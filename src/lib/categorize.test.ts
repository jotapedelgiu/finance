import { describe, expect, it } from 'vitest'
import { matchCategory, ruleMatches } from './categorize'
import { merchantKey } from './text'

describe('merchantKey', () => {
  it.each([
    ['IFOOD *RESTAURANTE 123', 'ifood'],
    ['UBER *TRIP HELP.UBER.COM', 'uber'],
    ['Shotgun*London', 'shotgun'],
    ["McDonald's", 'mcdonald s'],
    ['Le Lakanal', 'le lakanal'],
    ['Café de l’Angle 75011', 'cafe de l angle'],
    ['PAG*123456 7890', 'pag'],
  ])('%s → %s', (input, expected) => expect(merchantKey(input)).toBe(expected))
})

describe('ruleMatches', () => {
  it('casa no início de palavra', () => {
    expect(ruleMatches('la p tite boulange de charlotte', 'boulange')).toBe(true)
    expect(ruleMatches('boulangerie paul', 'boulange')).toBe(true)
    expect(ruleMatches('compte d epargne', 'epargne')).toBe(true)
  })
  it('pega lojas de games', () => {
    expect(ruleMatches('epic games store', 'epic games')).toBe(true)
    expect(ruleMatches('battle net blizzard', 'battle net')).toBe(true) // "Battle.net"
  })
  it('não casa no meio de palavra', () => {
    expect(ruleMatches('superbe', 'uber')).toBe(false)
  })
  it('padrões curtos exigem palavra inteira', () => {
    expect(ruleMatches('gol linhas aereas', 'gol')).toBe(true)
    expect(ruleMatches('golf club', 'gol')).toBe(false)
    expect(ruleMatches('bolt eu', 'bolt')).toBe(true)
  })
})

describe('matchCategory', () => {
  const rules = [
    { id: 1, pattern: 'uber', categoryId: 10 },
    { id: 2, pattern: 'uber eats', categoryId: 20 },
  ]
  it('a regra mais específica vence', () => {
    expect(matchCategory('UBER *EATS PENDING', rules)).toBe(20)
    expect(matchCategory('Uber Eats Paris', rules)).toBe(20)
    expect(matchCategory('UBER *TRIP', rules)).toBe(10)
    expect(matchCategory('Franprix', rules)).toBeUndefined()
  })
})
