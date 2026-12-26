import Dexie, { type EntityTable, type Transaction as DexieTransaction } from 'dexie'
import { bestRule, matchCategory } from '../lib/categorize'
import { findDuplicates } from '../lib/dedupe'
import { ESSENTIAL_NAME, FIXED_IN_PLAN_NAME } from '../lib/budget'
import { matchText, normalizeText } from '../lib/text'
import { DEFAULT_CATEGORIES, MOVED_TO_COMPRAS, defaultRuleList } from './defaults'
import type { Account, Category, CategoryRule, ImportBatch, ImportProfile, Plan, Transaction } from './types'
import type { ParsedRow } from '../lib/csv/mapping'

export class FinanceDB extends Dexie {
  accounts!: EntityTable<Account, 'id'>
  transactions!: EntityTable<Transaction, 'id'>
  categories!: EntityTable<Category, 'id'>
  rules!: EntityTable<CategoryRule, 'id'>
  imports!: EntityTable<ImportBatch, 'id'>
  importProfiles!: EntityTable<ImportProfile, 'id'>
  plans!: EntityTable<Plan, 'id'>

  constructor() {
    super('finance')
    const stores = {
      accounts: '++id, name',
      transactions: '++id, accountId, importId, date, categoryId, &hash',
      categories: '++id, name, kind',
      rules: '++id, categoryId',
      imports: '++id, accountId, importedAt',
      importProfiles: '++id, &signature',
      plans: '++id, type',
    }
    this.version(1).stores(stores)
    // v2: moeda por conta e por planejamento (dados anteriores eram todos em BRL).
    this.version(2)
      .stores(stores)
      .upgrade(async (tx) => {
        await tx.table('accounts').toCollection().modify((a: Partial<Account>) => (a.currency ??= 'BRL'))
        await tx.table('plans').toCollection().modify((p: Partial<Plan>) => (p.currency ??= 'BRL'))
      })
    // v3, v4: dicionário de estabelecimentos maior; aplica às transações já importadas sem categoria.
    // Ao ampliar DEFAULT_RULES, crie uma nova versão com o mesmo upgrade para levar as regras a quem já usa o app.
    this.version(3).stores(stores).upgrade(syncDefaultRules)
    this.version(4).stores(stores).upgrade(syncDefaultRules)
    this.version(5).stores(stores).upgrade(syncDefaultRules) // lojas de games
    this.version(6).stores(stores).upgrade(addComprasCategory)
    this.version(7).stores(stores).upgrade(markMonthlyBills)
    // v8: remove duplicatas criadas ao importar o mesmo extrato em outro idioma, antes da correção do importador.
    this.version(8).stores(stores).upgrade(removeCrossImportDuplicates)
    // v9: categorias essenciais (protegidas no plano de gasto diário).
    this.version(9).stores(stores).upgrade(markEssential)
    // v10: transporte é gasto fixo no plano diário (passe mensal), salvo se o usuário já decidiu.
    this.version(10).stores(stores).upgrade(markFixedInPlan)

    this.on('populate', async (tx) => {
      await tx.table('categories').bulkAdd(DEFAULT_CATEGORIES.map(([name, kind, color]) => ({ name, kind, color })))
      await addMissingDefaultRules(tx)
      await markMonthlyBills(tx)
      await markEssential(tx)
      await markFixedInPlan(tx)
    })
  }
}

async function syncDefaultRules(tx: DexieTransaction) {
  await addMissingDefaultRules(tx)
  const rules = (await tx.table('rules').toArray()) as CategoryRule[]
  await tx
    .table('transactions')
    .filter((t: Transaction) => t.categoryId === undefined)
    .modify((t: Transaction) => {
      const categoryId = matchCategory(t.description, rules)
      if (categoryId !== undefined) t.categoryId = categoryId
    })
}

/**
 * Refaz, sobre os dados já gravados, a checagem que o importador passou a fazer: percorre as
 * importações na ordem em que aconteceram e, para cada uma, remove as transações que já existiam
 * na conta por importações anteriores (mesmo dia e mesmo valor, com descrição traduzida).
 * Só compara dentro do período em comum entre as importações.
 */
export async function removeCrossImportDuplicates(tx: DexieTransaction) {
  const imports = ((await tx.table('imports').toArray()) as ImportBatch[]).sort((a, b) => a.importedAt.localeCompare(b.importedAt))
  const all = (await tx.table('transactions').toArray()) as Transaction[]
  const byImport = new Map<number, Transaction[]>()
  for (const t of all) if (t.importId !== undefined) byImport.set(t.importId, [...(byImport.get(t.importId) ?? []), t])

  const kept = new Map<number, Transaction[]>() // por conta: transações das importações já processadas
  for (const imp of imports) {
    const rows = byImport.get(imp.id) ?? []
    const prior = kept.get(imp.accountId) ?? []
    if (rows.length && prior.length) {
      const dates = rows.map((r) => r.date).sort()
      const overlap = prior.filter((t) => t.date >= dates[0] && t.date <= dates[dates.length - 1])
      const dup = findDuplicates(rows as unknown as ParsedRow[], rows.map((r) => r.hash), overlap)
      const removed = rows.filter((_, i) => dup[i])
      if (removed.length) {
        await tx.table('transactions').bulkDelete(removed.map((t) => t.id))
        await tx.table('imports').update(imp.id, { imported: imp.imported - removed.length, duplicates: imp.duplicates + removed.length })
      }
      kept.set(imp.accountId, [...prior, ...rows.filter((_, i) => !dup[i])])
    } else {
      kept.set(imp.accountId, [...prior, ...rows])
    }
  }
}

/** v9: comida, saúde, transporte e moradia são essenciais, salvo se o usuário já decidiu. */
async function markFixedInPlan(tx: DexieTransaction) {
  await tx
    .table('categories')
    .filter((c: Category) => c.fixedInPlan === undefined && FIXED_IN_PLAN_NAME.test(normalizeText(c.name)))
    .modify({ fixedInPlan: true })
}

async function markEssential(tx: DexieTransaction) {
  await tx
    .table('categories')
    .filter((c: Category) => c.essential === undefined && ESSENTIAL_NAME.test(normalizeText(c.name)))
    .modify({ essential: true })
}

/** v7: aluguel e moradia são contas mensais (pagamento na virada do mês conta para o mês seguinte). */
async function markMonthlyBills(tx: DexieTransaction) {
  await tx
    .table('categories')
    .filter((c: Category) => c.monthlyBill === undefined && /^moradia$|aluguel|loyer|\brent\b/i.test(c.name))
    .modify({ monthlyBill: true })
}

/**
 * v6: cria "Compras", move para ela as regras de lojas que antes caíam em "Outras despesas"/"Lazer"
 * (só as que o usuário não alterou) e recategoriza as transações que vieram dessas regras.
 */
async function addComprasCategory(tx: DexieTransaction) {
  const categoriesTable = tx.table('categories')
  const categories = (await categoriesTable.toArray()) as Category[]
  const idByName = new Map(categories.map((c) => [c.name, c.id]))
  const [, kind, color] = DEFAULT_CATEGORIES.find(([name]) => name === 'Compras')!
  const comprasId = idByName.get('Compras') ?? ((await categoriesTable.add({ name: 'Compras', kind, color })) as number)

  /** id da regra movida → categoria que ela dava antes. */
  const previousCategory = new Map<number, number>()
  const rulesTable = tx.table('rules')
  for (const rule of (await rulesTable.toArray()) as CategoryRule[]) {
    const oldCategory = MOVED_TO_COMPRAS[matchText(rule.pattern)]
    const oldId = oldCategory && idByName.get(oldCategory)
    if (oldId !== undefined && rule.categoryId === oldId) {
      await rulesTable.update(rule.id, { categoryId: comprasId })
      previousCategory.set(rule.id, oldId)
    }
  }

  await syncDefaultRules(tx) // adiciona as novas lojas e categoriza o que estava sem categoria

  // Só muda a transação se a categoria atual é exatamente a que a regra movida dava:
  // uma escolha manual diferente (ex.: uma compra na Uniqlo posta em Lazer) é preservada.
  const rules = (await rulesTable.toArray()) as CategoryRule[]
  await tx
    .table('transactions')
    .filter((t: Transaction) => t.categoryId !== undefined)
    .modify((t: Transaction) => {
      const rule = bestRule(t.description, rules)
      if (rule && previousCategory.get(rule.id) === t.categoryId) t.categoryId = comprasId
    })
}

/** Adiciona as regras padrão que ainda não existem, para as categorias padrão que o usuário manteve. */
async function addMissingDefaultRules(tx: DexieTransaction) {
  const categories = (await tx.table('categories').toArray()) as Category[]
  const idByName = new Map(categories.map((c) => [c.name, c.id]))
  const existing = new Set(((await tx.table('rules').toArray()) as CategoryRule[]).map((r) => matchText(r.pattern)))
  const toAdd = defaultRuleList()
    .filter(([pattern, category]) => idByName.has(category) && !existing.has(matchText(pattern)))
    .map(([pattern, category]) => ({ pattern, categoryId: idByName.get(category)! }))
  await tx.table('rules').bulkAdd(toAdd)
}

export const db = new FinanceDB()
