import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '../db/db'
import { createBackup, parseBackup, restoreBackup, transactionsCsv } from './backup'

async function seed() {
  const accountId = (await db.accounts.add({ name: 'Revolut', currency: 'EUR', createdAt: '2026-01-01' })) as number
  const categoryId = (await db.categories.add({ name: 'Alimentação teste', kind: 'expense', color: '#fff' })) as number
  await db.rules.add({ pattern: 'franprix', categoryId })
  await db.transactions.bulkAdd([
    { accountId, date: '2026-01-02', description: 'Franprix, Paris "10"', amount: -385, categoryId, hash: 'h1' },
    { accountId, date: '2026-01-03', description: 'Sem categoria', amount: 120000, hash: 'h2' },
  ])
  return { accountId, categoryId }
}

describe('backup', () => {
  beforeEach(async () => {
    await db.open()
    for (const t of db.tables) await t.clear()
  })

  it('exporta, apaga tudo e restaura exatamente os mesmos dados (inclusive categorias escolhidas à mão)', async () => {
    const { categoryId } = await seed()
    const json = JSON.stringify(await createBackup())

    for (const t of db.tables) await t.clear()
    expect(await db.transactions.count()).toBe(0)

    const summary = await restoreBackup(parseBackup(json))
    expect(summary.transactions).toBe(2)
    const txs = await db.transactions.orderBy('date').toArray()
    expect(txs.map((t) => [t.description, t.amount, t.categoryId])).toEqual([
      ['Franprix, Paris "10"', -385, categoryId],
      ['Sem categoria', 120000, undefined],
    ])
    expect((await db.rules.toArray())[0]).toMatchObject({ pattern: 'franprix', categoryId })
  })

  it('restaurar substitui os dados atuais em vez de somar', async () => {
    await seed()
    const backup = await createBackup()
    await db.transactions.add({ accountId: 1, date: '2026-02-01', description: 'extra', amount: -1, hash: 'x' })
    await restoreBackup(backup)
    expect(await db.transactions.count()).toBe(2)
  })

  it('gera CSV com categoria por extenso e escapa vírgulas e aspas', async () => {
    await seed()
    const csv = await transactionsCsv()
    const lines = csv.split('\r\n')
    expect(lines[0]).toBe('data,conta,moeda,descricao,valor,categoria,tipo_categoria')
    expect(lines[1]).toBe('2026-01-02,Revolut,EUR,"Franprix, Paris ""10""",-3.85,Alimentação teste,expense')
    expect(lines[2]).toBe('2026-01-03,Revolut,EUR,Sem categoria,1200.00,,')
  })

  it('recusa arquivos que não são backup', () => {
    expect(() => parseBackup('isto não é json')).toThrow(/ilegível/)
    expect(() => parseBackup('{"format":99}')).toThrow(/não parece ser um backup/)
    expect(() => parseBackup(JSON.stringify({ format: 1, tables: {} }))).toThrow(/falta a tabela/)
  })
})
