import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { describe, expect, it } from 'vitest'
import { FinanceDB } from './db'

const STORES = {
  accounts: '++id, name',
  transactions: '++id, accountId, importId, date, categoryId, &hash',
  categories: '++id, name, kind',
  rules: '++id, categoryId',
  imports: '++id, accountId, importedAt',
  importProfiles: '++id, &signature',
  plans: '++id, type',
}

describe('migração v9 → v10 (transporte fixo no plano)', () => {
  it('marca Transporte como fixo e respeita decisão anterior', async () => {
    await Dexie.delete('finance')
    const old = new Dexie('finance')
    old.version(9).stores(STORES)
    await old.open()
    await old.table('categories').bulkAdd([
      { name: 'Transporte', kind: 'expense', color: '#000' },
      { name: 'Lazer', kind: 'expense', color: '#000' },
      { name: 'Assinaturas', kind: 'expense', color: '#000', fixedInPlan: false },
    ])
    old.close()
    const db = new FinanceDB()
    await db.open()
    const fixedNames = (await db.categories.toArray()).filter((c) => c.fixedInPlan).map((c) => c.name)
    expect(fixedNames).toEqual(['Transporte'])
    db.close()
  })
})

describe('migração v8 → v9 (categorias essenciais)', () => {
  it('marca comida, saúde, transporte e moradia; respeita o que o usuário já decidiu', async () => {
    await Dexie.delete('finance')
    const old = new Dexie('finance')
    old.version(8).stores(STORES)
    await old.open()
    await old.table('categories').bulkAdd([
      { name: 'Alimentação', kind: 'expense', color: '#000' },
      { name: 'Saúde', kind: 'expense', color: '#000' },
      { name: 'Moradia', kind: 'expense', color: '#000' },
      { name: 'Transporte', kind: 'expense', color: '#000', essential: false }, // decisão do usuário
      { name: 'Lazer', kind: 'expense', color: '#000' },
      { name: 'Tabac', kind: 'expense', color: '#000' },
    ])
    old.close()

    const db = new FinanceDB()
    await db.open()
    const essential = (await db.categories.toArray()).filter((c) => c.essential).map((c) => c.name)
    expect(essential.sort((a, b) => a.localeCompare(b))).toEqual(['Alimentação', 'Moradia', 'Saúde'])
    db.close()
  })
})

describe('migração v7 → v8 (duplicatas entre idiomas)', () => {
  it('remove as traduções duplicadas e mantém o que é novo', async () => {
    await Dexie.delete('finance')
    const old = new Dexie('finance')
    old.version(7).stores(STORES)
    await old.open()
    const t = (importId: number, date: string, description: string, amount: number, hash: string) => ({
      accountId: 1,
      importId,
      date,
      description,
      amount,
      hash,
    })
    await old.table('imports').bulkAdd([
      { id: 1, accountId: 1, fileName: 'fr.csv', importedAt: '2026-11-18T10:00:00Z', imported: 3, duplicates: 0 },
      { id: 2, accountId: 1, fileName: 'en.csv', importedAt: '2026-11-18T11:00:00Z', imported: 3, duplicates: 2 },
    ])
    await old.table('transactions').bulkAdd([
      // importação francesa
      t(1, '2026-10-29', 'Paiement envoyé par ACME', 202952, 'fr1'),
      t(1, '2026-10-29', 'Franprix', -385, 'fr2'),
      t(1, '2026-10-30', "À EUR Compte d'épargne", -3000, 'fr3'),
      // importação inglesa (o importador antigo só pulou o que tinha descrição idêntica)
      t(2, '2026-10-29', 'Payment from ACME', 202952, 'en1'), // tradução → remover
      t(2, '2026-10-30', 'To EUR Savings', -3000, 'en2'), // tradução → remover
      t(2, '2025-09-01', 'Top up', 30142, 'en3'), // período que só o arquivo inglês tem → manter
    ])
    old.close()

    const db = new FinanceDB()
    await db.open()
    const descriptions = (await db.transactions.toArray()).map((x) => x.description).sort((a, b) => a.localeCompare(b))
    expect(descriptions).toEqual(["À EUR Compte d'épargne", 'Franprix', 'Paiement envoyé par ACME', 'Top up'])
    const en = await db.imports.get(2)
    expect(en).toMatchObject({ imported: 1, duplicates: 4 })
    db.close()
  })
})

describe('migração v6 → v7 (contas mensais)', () => {
  it('marca Moradia e categorias de aluguel, e nada mais', async () => {
    await Dexie.delete('finance')
    const old = new Dexie('finance')
    old.version(6).stores(STORES)
    await old.open()
    await old.table('categories').bulkAdd([
      { name: 'Moradia', kind: 'expense', color: '#000' },
      { name: 'Aluguel', kind: 'expense', color: '#000' },
      { name: 'Parents', kind: 'expense', color: '#000' },
      { name: 'Lazer', kind: 'expense', color: '#000' },
    ])
    old.close()

    const db = new FinanceDB()
    await db.open()
    const marked = (await db.categories.toArray()).filter((c) => c.monthlyBill).map((c) => c.name)
    expect(marked.sort()).toEqual(['Aluguel', 'Moradia'])
    db.close()
  })
})

describe('migração v5 → v6 (categoria Compras)', () => {
  it('move regras e transações de lojas para Compras, preservando escolhas do usuário', async () => {
    // Banco como estava na v5.
    await Dexie.delete('finance')
    const old = new Dexie('finance')
    old.version(5).stores(STORES)
    await old.open()
    const outras = (await old.table('categories').add({ name: 'Outras despesas', kind: 'expense', color: '#8a8984' })) as number
    const lazer = (await old.table('categories').add({ name: 'Lazer', kind: 'expense', color: '#008300' })) as number
    const alimentacao = (await old.table('categories').add({ name: 'Alimentação', kind: 'expense', color: '#eda100' })) as number
    await old.table('rules').bulkAdd([
      { pattern: 'uniqlo', categoryId: outras }, // padrão → deve ir para Compras
      { pattern: 'fnac', categoryId: lazer }, // padrão → deve ir para Compras
      { pattern: 'amazon', categoryId: alimentacao }, // o usuário mudou → fica
    ])
    const tx = (description: string, categoryId?: number, hash = description) => ({
      accountId: 1,
      date: '2026-10-01',
      description,
      amount: -1000,
      categoryId,
      hash,
    })
    await old.table('transactions').bulkAdd([
      tx('UNIQLO PARIS', outras),
      tx('FNAC.COM', lazer),
      tx('AMAZON EU', alimentacao),
      tx('ZALANDO', undefined), // sem categoria → nova regra pega
      tx('UNIQLO OPERA', lazer, 'u2'), // o usuário pôs em Lazer à mão → fica
    ])
    old.close()

    const db = new FinanceDB()
    await db.open()
    const compras = await db.categories.where('name').equals('Compras').first()
    expect(compras).toBeDefined()
    const byDescription = new Map((await db.transactions.toArray()).map((t) => [t.description, t.categoryId]))
    expect(byDescription.get('UNIQLO PARIS')).toBe(compras!.id)
    expect(byDescription.get('FNAC.COM')).toBe(compras!.id)
    expect(byDescription.get('ZALANDO')).toBe(compras!.id)
    expect(byDescription.get('AMAZON EU')).toBe(alimentacao)
    expect(byDescription.get('UNIQLO OPERA')).toBe(lazer)
    db.close()
  })
})
