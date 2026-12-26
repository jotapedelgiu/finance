import { type Account, type Category, type Cents, type Currency, LATE_PAYMENT_DAY, type Transaction } from '../db/types'

/** Moedas em uso, da mais frequente para a menos (por nº de contas). */
export function currenciesInUse(accounts: Account[]): Currency[] {
  const count = new Map<Currency, number>()
  for (const a of accounts) count.set(a.currency, (count.get(a.currency) ?? 0) + 1)
  return [...count.entries()].sort((a, b) => b[1] - a[1]).map(([c]) => c)
}

/** Valores de moedas diferentes não podem ser somados: as análises sempre olham uma moeda por vez. */
export function inCurrency(transactions: Transaction[], accounts: Account[], currency: Currency): Transaction[] {
  const ids = new Set(accounts.filter((a) => a.currency === currency).map((a) => a.id))
  return transactions.filter((t) => ids.has(t.accountId))
}

export interface MonthSummary {
  month: string // YYYY-MM
  income: Cents
  expense: Cents // valor positivo
  net: Cents
}

export interface CategoryTotal {
  categoryId: number | undefined
  name: string
  color: string
  total: Cents // valor positivo
}

const UNCATEGORIZED = { name: 'Sem categoria', color: '#b5b4ad' }

/** Transferências (entre contas, aplicações) não contam como receita nem despesa. */
export function excludeTransfers(transactions: Transaction[], categories: Category[]): Transaction[] {
  const transferIds = new Set(categories.filter((c) => c.kind === 'transfer').map((c) => c.id))
  return transactions.filter((t) => t.categoryId === undefined || !transferIds.has(t.categoryId))
}

export function monthlySummary(transactions: Transaction[]): MonthSummary[] {
  const byMonth = new Map<string, MonthSummary>()
  for (const t of transactions) {
    const month = t.date.slice(0, 7)
    const m = byMonth.get(month) ?? { month, income: 0, expense: 0, net: 0 }
    if (t.amount >= 0) m.income += t.amount
    else m.expense -= t.amount
    m.net += t.amount
    byMonth.set(month, m)
  }
  return [...byMonth.values()].sort((a, b) => a.month.localeCompare(b.month))
}

export function expenseByCategory(transactions: Transaction[], categories: Category[]): CategoryTotal[] {
  const byId = new Map(categories.map((c) => [c.id, c]))
  const totals = new Map<number | undefined, Cents>()
  for (const t of transactions) {
    if (t.amount >= 0) continue
    totals.set(t.categoryId, (totals.get(t.categoryId) ?? 0) - t.amount)
  }
  return [...totals.entries()]
    .map(([categoryId, total]) => {
      const c = categoryId !== undefined ? byId.get(categoryId) : undefined
      return { categoryId, total, name: c?.name ?? UNCATEGORIZED.name, color: c?.color ?? UNCATEGORIZED.color }
    })
    .sort((a, b) => b.total - a.total)
}

/** Sobra média por mês — base para estimar a capacidade de aporte nos planejamentos. */
export function averageMonthlyNet(summary: MonthSummary[]): Cents {
  if (!summary.length) return 0
  return Math.round(summary.reduce((acc, m) => acc + m.net, 0) / summary.length)
}

/** Mês `YYYY-MM` deslocado em `delta` meses. */
export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number)
  const d = new Date(y, m - 1 + delta, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

/** Categorias marcadas como conta mensal. */
export function monthlyBillIds(categories: Category[]): Set<number> {
  return new Set(categories.filter((c) => c.monthlyBill).map((c) => c.id))
}

/**
 * Mês a que a transação se refere. Igual ao mês da data, exceto contas mensais pagas a partir
 * do dia LATE_PAYMENT_DAY: o aluguel pago em 30/07 é o de agosto.
 */
export function referenceMonth(t: Transaction, monthlyBills: Set<number>): string {
  const month = t.date.slice(0, 7)
  const late = t.categoryId !== undefined && monthlyBills.has(t.categoryId) && Number(t.date.slice(8, 10)) >= LATE_PAYMENT_DAY
  return late ? shiftMonth(month, 1) : month
}

/** Chave de categoria nos gráficos: o id, ou "none" para sem categoria. */
export type CategoryKey = number | 'none'

export interface CategoryBreakdown {
  income: Map<CategoryKey, Cents>
  expense: Map<CategoryKey, Cents> // valores positivos
}

/** Entradas e saídas por período (`keyOf` diz o período de cada transação), separadas por categoria. */
export function breakdownByCategory(
  transactions: Transaction[],
  keyOf: (t: Transaction) => string,
): Map<string, CategoryBreakdown> {
  const byPeriod = new Map<string, CategoryBreakdown>()
  for (const t of transactions) {
    const period = keyOf(t)
    let m = byPeriod.get(period)
    if (!m) {
      m = { income: new Map(), expense: new Map() }
      byPeriod.set(period, m)
    }
    const key: CategoryKey = t.categoryId ?? 'none'
    const side = t.amount >= 0 ? m.income : m.expense
    side.set(key, (side.get(key) ?? 0) + Math.abs(t.amount))
  }
  return byPeriod
}
