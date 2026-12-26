import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '../db/db'
import type { CategoryRule, Transaction } from '../db/types'
import { matchCategory } from './categorize'
import { categorizeByAmount, repeatedAmounts } from './importer'

const rule = (pattern: string, categoryId: number, amount?: number) => ({ id: 1, pattern, categoryId, amount }) as CategoryRule
const tx = (id: number, description: string, amount: number, categoryId?: number) =>
  ({ id, accountId: 1, date: '2026-10-01', description, amount, categoryId, hash: `h${id}` }) as Transaction

describe('regra por valor', () => {
  const rules = [rule('franprix', 4), rule('', 15, 1625)]

  it('classifica gasto de valor exato quando nenhum nome casa', () => {
    expect(matchCategory('Le Clichy', rules, -1625)).toBe(15)
    expect(matchCategory('Le Mozart', rules, -1625)).toBe(15)
  })
  it('a regra por nome vale mais que a por valor', () => {
    expect(matchCategory('Franprix', rules, -1625)).toBe(4)
  })
  it('não pega outro valor, nem entrada com o mesmo valor', () => {
    expect(matchCategory('Le Clichy', rules, -1626)).toBeUndefined()
    expect(matchCategory('Le Clichy', rules, 1625)).toBeUndefined()
    expect(matchCategory('Le Clichy', rules)).toBeUndefined()
  })
})

describe('valores repetidos', () => {
  const txs = [
    tx(1, 'Le Clichy', -1625),
    tx(2, 'Le Mozart', -1625),
    tx(3, 'Relay', -1625),
    tx(4, 'Tabac', -1625, 15), // já categorizada: fora
    tx(5, 'Franprix', -300),
    tx(6, 'Franprix', -300),
    tx(7, 'Salário', 1625), // entrada: fora
  ]
  it('lista os valores que se repetem entre as sem categoria, do maior total', () => {
    expect(repeatedAmounts(txs)).toEqual([
      { amount: 1625, count: 3, total: 4875, examples: ['Le Clichy', 'Le Mozart', 'Relay'] },
    ])
  })
})

describe('categorizeByAmount', () => {
  beforeEach(async () => {
    await db.open()
    for (const t of db.tables) await t.clear()
  })

  it('classifica só as sem categoria do valor, cria a regra e não mexe no resto', async () => {
    await db.transactions.bulkAdd([
      tx(1, 'Le Clichy', -1625),
      tx(2, 'Le Mozart', -1625),
      tx(3, 'Relay', -1625, 7), // já tinha categoria: preservada
      tx(4, 'Outro', -1626),
    ])
    const updated = await categorizeByAmount(1625, 15)
    expect(updated).toBe(2)
    const byId = new Map((await db.transactions.toArray()).map((t) => [t.id, t.categoryId]))
    expect(byId.get(1)).toBe(15)
    expect(byId.get(2)).toBe(15)
    expect(byId.get(3)).toBe(7)
    expect(byId.get(4)).toBeUndefined()
    expect(await db.rules.toArray()).toMatchObject([{ pattern: '', categoryId: 15, amount: 1625 }])
  })

  it('chamar de novo troca a categoria da regra em vez de duplicar', async () => {
    await categorizeByAmount(1625, 15)
    await categorizeByAmount(1625, 9)
    const rules = await db.rules.toArray()
    expect(rules).toHaveLength(1)
    expect(rules[0].categoryId).toBe(9)
  })
})
