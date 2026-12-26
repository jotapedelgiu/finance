import type { Category, Cents, ISODate, Transaction } from '../db/types'
import type { BalanceSeries } from './balance'
import { merchantKey } from './text'

/**
 * Um período de análise (mês do calendário ou ciclo de salário a salário), no formato de extrato:
 * começou com + entrou − saiu = terminou com.
 */
export interface PeriodFlow {
  /** Identificador do período: "YYYY-MM" (mês) ou a data de início do ciclo. */
  key: string
  from: ISODate
  to: ISODate
  start: Cents
  income: Cents
  expense: Cents // positivo
  end: Cents
}

/** Função que diz a que período pertence uma data. */
export type PeriodOf = (date: ISODate) => string

export const monthOf: PeriodOf = (date) => date.slice(0, 7)

/** Chave de período para datas fora do intervalo analisado. */
export const OUTSIDE = 'outside'

/** Ciclos de salário: cada data de pagamento abre um ciclo, que vai até a véspera do próximo. */
export function cycleOf(paydays: ISODate[], fallbackStart: ISODate): PeriodOf {
  const sorted = [...paydays].sort()
  return (date) => {
    // Antes do início do gráfico: fora de qualquer ciclo (antes ia parar no primeiro ciclo).
    if (date < fallbackStart) return OUTSIDE
    let key = fallbackStart
    for (const p of sorted) {
      if (p > date) break
      key = p
    }
    return key
  }
}

/** Agrupa os dias do saldo e as transações nos períodos. Inclui transferências: elas movem o saldo. */
export function periodFlow(series: BalanceSeries, transactions: Transaction[], periodOf: PeriodOf): PeriodFlow[] {
  const firstDay = series.days[0].date
  const lastDay = series.days[series.days.length - 1].date
  const flows = new Map<string, PeriodFlow>()
  let previousEnd = series.opening
  for (const { date, balance } of series.days) {
    const key = periodOf(date)
    let f = flows.get(key)
    if (!f) {
      f = { key, from: date, to: date, start: previousEnd, income: 0, expense: 0, end: balance }
      flows.set(key, f)
    }
    f.to = date
    f.end = balance
    previousEnd = balance
  }
  for (const t of transactions) {
    if (!series.accountIds.has(t.accountId) || t.date < firstDay || t.date > lastDay) continue
    const f = flows.get(periodOf(t.date))!
    if (t.amount >= 0) f.income += t.amount
    else f.expense -= t.amount
  }
  return [...flows.values()]
}

export interface PaydaySource {
  /** Chave do estabelecimento (ver `merchantKey`). */
  merchant: string
  /** Descrição de exemplo, para mostrar ao usuário. */
  label: string
  total: Cents
  months: number
}

/**
 * Receitas recorrentes que podem marcar o início de um ciclo, da mais provável para a menos:
 * aparecem em pelo menos 2 meses; vem primeiro o que estiver na categoria "Salário",
 * depois o maior valor total.
 */
export function paydayCandidates(transactions: Transaction[], categories: Category[]): PaydaySource[] {
  const salaryIds = new Set(categories.filter((c) => c.kind === 'income' && /salario|salary|salaire/i.test(c.name.normalize('NFD').replace(/\p{Diacritic}/gu, ''))).map((c) => c.id))
  const groups = new Map<string, PaydaySource & { monthSet: Set<string>; salary: boolean }>()
  for (const t of transactions) {
    if (t.amount <= 0) continue
    const merchant = merchantKey(t.description)
    const g = groups.get(merchant) ?? { merchant, label: t.description, total: 0, months: 0, monthSet: new Set(), salary: false }
    g.total += t.amount
    g.monthSet.add(t.date.slice(0, 7))
    g.salary ||= t.categoryId !== undefined && salaryIds.has(t.categoryId)
    groups.set(merchant, g)
  }
  const merchants = [...groups.values()]
    .filter((g) => g.monthSet.size >= 2)
    .sort((a, b) => Number(b.salary) - Number(a.salary) || b.total - a.total)
    .map(({ merchant, label, total, monthSet }) => ({ merchant, label, total, months: monthSet.size }))

  // Se há categoria de salário, ela vem primeiro: junta o mesmo salário com descrições diferentes
  // (ex.: o extrato em francês e em inglês) e não depende do nome de quem paga.
  const salaryTx = transactions.filter((t) => t.amount > 0 && t.categoryId !== undefined && salaryIds.has(t.categoryId))
  const salaryMonths = new Set(salaryTx.map((t) => t.date.slice(0, 7)))
  if (salaryMonths.size < 2) return merchants
  const byCategory: PaydaySource = {
    merchant: `${CATEGORY_SOURCE}${[...salaryIds].join(',')}`,
    label: `Categoria ${categories.filter((c) => salaryIds.has(c.id)).map((c) => c.name).join(', ')}`,
    total: salaryTx.reduce((a, t) => a + t.amount, 0),
    months: salaryMonths.size,
  }
  return [byCategory, ...merchants]
}

/** Prefixo da fonte "categoria de salário" (em vez de um estabelecimento). */
export const CATEGORY_SOURCE = 'category:'

/** Datas de pagamento de uma fonte; pagamentos a menos de 10 dias do anterior (ex.: salário em duas partes) contam como um. */
export function paydaysOf(transactions: Transaction[], merchant: string): ISODate[] {
  const categoryIds = merchant.startsWith(CATEGORY_SOURCE) ? new Set(merchant.slice(CATEGORY_SOURCE.length).split(',').map(Number)) : null
  const matches = (t: Transaction) =>
    categoryIds ? t.categoryId !== undefined && categoryIds.has(t.categoryId) : merchantKey(t.description) === merchant
  const dates = [...new Set(transactions.filter((t) => t.amount > 0 && matches(t)).map((t) => t.date))].sort()
  const merged: ISODate[] = []
  for (const d of dates) {
    const last = merged[merged.length - 1]
    if (!last || daysBetween(last, d) >= 10) merged.push(d)
  }
  return merged
}

function daysBetween(a: ISODate, b: ISODate): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000)
}
