import type { Category, Cents, ISODate, Transaction } from '../db/types'
import { monthlyBillIds, referenceMonth, shiftMonth } from './analytics'
import { normalizeText } from './text'

/** Categorias de receita cujo nome indica salário. */
export function salaryCategoryIds(categories: Category[]): Set<number> {
  return new Set(
    categories.filter((c) => c.kind === 'income' && /salario|salaire|salary|payroll/.test(normalizeText(c.name))).map((c) => c.id),
  )
}

/** Categorias de receita de auxílios (CAF, allocations…), que entram na renda do mês junto com o salário. */
export function benefitCategoryIds(categories: Category[]): Set<number> {
  return new Set(
    categories.filter((c) => c.kind === 'income' && /\bcaf\b|allocation|auxilio/.test(normalizeText(c.name))).map((c) => c.id),
  )
}

/** Total recebido em cada mês nas categorias indicadas. */
export function incomeByMonth(transactions: Transaction[], ids: Set<number>, months: string[]): Map<string, Cents> {
  const totals = new Map<string, Cents>(months.map((m) => [m, 0]))
  for (const t of transactions) {
    if (t.amount <= 0 || t.categoryId === undefined || !ids.has(t.categoryId)) continue
    const month = t.date.slice(0, 7)
    if (totals.has(month)) totals.set(month, (totals.get(month) ?? 0) + t.amount)
  }
  return totals
}

export interface SalaryMonth {
  month: string // YYYY-MM
  amount: Cents
  /** Soma desde o primeiro mês da janela até este. */
  cumulative: Cents
  /** Salário do mês menos a média; `null` no mês atual se o salário ainda não caiu. */
  deviation: Cents | null
  /** Soma das diferenças até este mês: quanto você está acima (+) ou abaixo (−) do ritmo médio. */
  cumulativeDeviation: Cents | null
}

export interface SalarySummary {
  months: SalaryMonth[]
  total: Cents
  /** Média dos meses em que caiu salário. */
  average: Cents
  monthsPaid: number
  /** Último salário recebido. */
  last?: { date: ISODate; amount: Cents }
}

/** Salários dos últimos `n` meses (até o mês de `today`), mês a mês e acumulado. Só entradas da categoria de salário. */
export function salarySeries(transactions: Transaction[], salaryIds: Set<number>, today: ISODate, n = 12): SalarySummary {
  const current = today.slice(0, 7)
  const window = Array.from({ length: n }, (_, i) => shiftMonth(current, i - n + 1))
  const salaries = transactions.filter((t) => t.amount > 0 && t.categoryId !== undefined && salaryIds.has(t.categoryId))
  let cumulative = 0
  const amounts = window.map((month) => {
    const amount = salaries.filter((t) => t.date.startsWith(month)).reduce((a, t) => a + t.amount, 0)
    cumulative += amount
    return { month, amount, cumulative }
  })
  const paid = amounts.filter((m) => m.amount > 0)
  const average = paid.length ? Math.round(cumulative / paid.length) : 0

  // Diferença para a média. O mês atual sem salário ainda não conta (o salário só não caiu ainda);
  // um mês passado sem salário conta como −média.
  let runningDeviation = 0
  const months: SalaryMonth[] = amounts.map((m) => {
    if (!paid.length || (m.month === current && m.amount === 0)) return { ...m, deviation: null, cumulativeDeviation: null }
    const deviation = m.amount - average
    runningDeviation += deviation
    return { ...m, deviation, cumulativeDeviation: runningDeviation }
  })
  const latest = salaries.filter((t) => t.date.slice(0, 7) <= current).sort((a, b) => b.date.localeCompare(a.date))[0]
  return {
    months,
    total: cumulative,
    average,
    monthsPaid: paid.length,
    last: latest && { date: latest.date, amount: latest.amount },
  }
}

/**
 * Gasto total de cada mês: tudo o que saiu, inclusive o aluguel, menos transferências entre contas
 * suas. O aluguel conta no mês a que se refere (pago em 30/07 = agosto), para cada mês ter um só.
 */
export function monthlySpending(transactions: Transaction[], categories: Category[], months: string[]): Map<string, Cents> {
  const transferIds = new Set(categories.filter((c) => c.kind === 'transfer').map((c) => c.id))
  const bills = monthlyBillIds(categories)
  const wanted = new Set(months)
  const totals = new Map<string, Cents>(months.map((m) => [m, 0]))
  for (const t of transactions) {
    if (t.amount >= 0 || (t.categoryId !== undefined && transferIds.has(t.categoryId))) continue
    const month = referenceMonth(t, bills)
    if (wanted.has(month)) totals.set(month, (totals.get(month) ?? 0) - t.amount)
  }
  return totals
}
