import type { Category, Cents, ISODate, Transaction } from '../db/types'
import { monthlyBillIds, referenceMonth, shiftMonth } from './analytics'
import { normalizeText } from './text'

/** Nomes (sem acento) tratados como essenciais quando o usuário ainda não marcou nenhuma categoria. */
export const ESSENTIAL_NAME = /^(alimentacao|saude|transporte|moradia)$/

/** Nomes (sem acento) tratados como gasto fixo no plano diário por padrão. */
export const FIXED_IN_PLAN_NAME = /^transporte$/

/** Categorias essenciais nunca recebem menos que esta fração do que costumam gastar (a menos que o orçamento não permita). */
export const ESSENTIAL_FLOOR = 0.9

/** Meses completos usados para aprender o perfil de gasto e a renda. */
export const HISTORY_MONTHS = 6

export function essentialIds(categories: Category[]): Set<number> {
  const decided = categories.some((c) => c.essential !== undefined)
  return new Set(
    categories.filter((c) => (decided ? c.essential : ESSENTIAL_NAME.test(normalizeText(c.name)))).map((c) => c.id),
  )
}

/**
 * Quanto do gasto habitual cada grupo recebe: orçamento ÷ gasto habitual do mês, mas nunca abaixo de
 * ESSENTIAL_FLOOR para as essenciais (o corte vem das demais). `null` se não há perfil.
 */
export function scaleFactors(
  budget: Cents,
  weekdays: number[],
  profile: Map<string, number[]>,
  essential: Set<string>,
): { kEss: number; kRest: number } | null {
  let E = 0
  let R = 0
  for (const [c, row] of profile) {
    const total = weekdays.reduce((s, w) => s + row[w], 0)
    if (essential.has(c)) E += total
    else R += total
  }
  if (E + R <= 0) return null
  const k = budget / (E + R)
  if (k >= 1) return { kEss: k, kRest: k }
  const kEss = Math.min(Math.max(k, ESSENTIAL_FLOOR), E > 0 ? budget / E : 1)
  return { kEss, kRest: R > 0 ? Math.max(0, (budget - kEss * E) / R) : 0 }
}

/** Últimos `n` meses completos antes do mês de `today`, do mais antigo ao mais recente. */
export function recentMonths(today: ISODate, n: number): string[] {
  const current = today.slice(0, 7)
  return Array.from({ length: n }, (_, i) => shiftMonth(current, i - n))
}

const median = (values: number[]) => {
  if (!values.length) return 0
  const s = [...values].sort((a, b) => a - b)
  return s[Math.floor(s.length / 2)]
}

export interface RecentFinances {
  /** Renda média por mês (exclui transferências). */
  income: Cents
  /** Contas mensais (aluguel) típicas por mês — a mediana, para ignorar acertos pontuais. */
  bills: Cents
  /** Meses com dados que entraram na conta. */
  months: number
}

/** Renda e contas mensais dos últimos meses completos. */
export function recentFinances(transactions: Transaction[], categories: Category[], today: ISODate): RecentFinances {
  const window = recentMonths(today, HISTORY_MONTHS)
  const transferIds = new Set(categories.filter((c) => c.kind === 'transfer').map((c) => c.id))
  const billIds = monthlyBillIds(categories)
  const withData = new Set(transactions.map((t) => t.date.slice(0, 7)))
  const months = window.filter((m) => withData.has(m))
  if (!months.length) return { income: 0, bills: 0, months: 0 }

  const income = transactions
    .filter((t) => t.amount > 0 && months.includes(t.date.slice(0, 7)) && !(t.categoryId !== undefined && transferIds.has(t.categoryId)))
    .reduce((a, t) => a + t.amount, 0)
  const billsByMonth = months.map((m) =>
    -transactions
      .filter((t) => t.amount < 0 && t.categoryId !== undefined && billIds.has(t.categoryId) && referenceMonth(t, billIds) === m)
      .reduce((a, t) => a + t.amount, 0),
  )
  return { income: Math.round(income / months.length), bills: median(billsByMonth), months: months.length }
}

/** Orçamento do dia a dia que deixa `savingsGoal` por mês: renda − contas mensais − poupança (arredondado a 10). */
export function suggestBudget({ income, bills }: Pick<RecentFinances, 'income' | 'bills'>, savingsGoal: Cents): Cents {
  return Math.max(0, Math.round((income - bills - savingsGoal) / 1000) * 1000)
}
