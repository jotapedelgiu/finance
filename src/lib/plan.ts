import type { Cents, ISODate } from '../db/types'
import { scaleFactors } from './budget'

/**
 * Plano de gasto diário por ocasiões.
 *
 * A média por dia da semana dilui gastos que acontecem de vez em quando (sair à noite numa sexta
 * a cada três vira "12 € toda sexta"). Aqui cada categoria é planejada do jeito que acontece:
 * - contínua (comida): um pouco quase todo dia, mais no dia do mercado;
 * - ocasional (lazer, compras): algumas vezes no mês, com valor cheio, só nos dias da semana em que
 *   costuma acontecer — e zero nos outros;
 * - contas fixas (passe, assinaturas): no dia do mês em que costumam cair.
 */

const weekdayOf = (date: ISODate) => new Date(`${date}T12:00:00Z`).getUTCDay() // 0 = domingo
const dayOfMonth = (date: ISODate) => Number(date.slice(8, 10))

/** Categorias com gasto em pelo menos estes dias por mês são tratadas como contínuas. */
export const CONTINUOUS_DAYS_PER_MONTH = 12

export interface HistoryItem {
  date: ISODate
  /** Valor gasto, positivo. */
  cents: Cents
  /** Chave da categoria (id como texto, ou "none"). */
  category: string
  /** Estabelecimento + valor arredondado: identifica cobranças recorrentes (ex.: "apple|17"). */
  key: string
  label: string
}

export interface FixedCharge {
  key: string
  label: string
  category: string
  amount: Cents
  /** Dia do mês em que costuma cair. */
  day: number
}

export interface CategoryHabit {
  category: string
  /** Gasto habitual por mês (sem contas fixas). */
  monthly: Cents
  /** Média por dia do calendário, por dia da semana. */
  perWeekday: number[]
  /** Fração dos dias daquele dia da semana em que houve gasto. */
  frequency: number[]
  /** Em quantos dias por mês costuma haver gasto. */
  daysPerMonth: number
  continuous: boolean
  /** Dias da semana em que costuma acontecer. */
  defaultWeekdays: number[]
}

const median = (values: number[]) => {
  if (!values.length) return 0
  const s = [...values].sort((a, b) => a - b)
  return s[Math.floor(s.length / 2)]
}

/** Aprende, de `months` meses completos de histórico, os hábitos por categoria e as contas fixas. */
export function learnHabits(items: HistoryItem[], months: string[]): { habits: Map<string, CategoryHabit>; fixed: FixedCharge[] } {
  const inWindow = items.filter((it) => months.includes(it.date.slice(0, 7)))
  const n = Math.max(1, months.length)

  // Contas fixas: mesma cobrança (estabelecimento + valor) em ao menos 2/3 dos meses, ~1 vez por mês e
  // quase sempre perto do mesmo dia do mês — é o que distingue uma assinatura de um café de 2 € frequente.
  const byKey = new Map<string, HistoryItem[]>()
  for (const it of inWindow) byKey.set(it.key, [...(byKey.get(it.key) ?? []), it])
  const fixed: FixedCharge[] = []
  const fixedKeys = new Set<string>()
  for (const [key, list] of byKey) {
    const monthsSeen = new Set(list.map((it) => it.date.slice(0, 7))).size
    const usualDay = median(list.map((it) => dayOfMonth(it.date)))
    const nearUsualDay = list.filter((it) => {
      const diff = Math.abs(dayOfMonth(it.date) - usualDay)
      return Math.min(diff, 31 - diff) <= 4 // 30/31 e 1º do mês contam como perto
    }).length
    const recurring =
      monthsSeen >= Math.max(2, Math.ceil((2 * n) / 3)) && list.length <= monthsSeen * 1.5 && nearUsualDay >= 0.8 * list.length
    if (recurring) {
      fixedKeys.add(key)
      const tally = new Map<string, number>()
      for (const it of list) tally.set(it.category, (tally.get(it.category) ?? 0) + 1)
      fixed.push({
        key,
        label: list[list.length - 1].label,
        category: [...tally].sort((a, b) => b[1] - a[1])[0][0],
        amount: Math.round(median(list.map((it) => it.cents))),
        day: median(list.map((it) => dayOfMonth(it.date))),
      })
    }
  }

  // Quantos dias de cada dia da semana há na janela.
  const counts = new Array<number>(7).fill(0)
  for (const m of months) {
    const [y, mo] = m.split('-').map(Number)
    const last = new Date(y, mo, 0).getDate()
    for (let d = 1; d <= last; d++) counts[new Date(y, mo - 1, d).getDay()]++
  }

  // Totais diários por categoria (sem as contas fixas).
  const daily = new Map<string, Map<ISODate, number>>()
  for (const it of inWindow) {
    if (fixedKeys.has(it.key)) continue
    const m = daily.get(it.category) ?? new Map<ISODate, number>()
    m.set(it.date, (m.get(it.date) ?? 0) + it.cents)
    daily.set(it.category, m)
  }

  const habits = new Map<string, CategoryHabit>()
  for (const [category, days] of daily) {
    const sum = new Array<number>(7).fill(0)
    const hits = new Array<number>(7).fill(0)
    for (const [date, cents] of days) {
      const w = weekdayOf(date)
      sum[w] += cents
      if (cents > 0) hits[w]++
    }
    const perWeekday = sum.map((v, w) => (counts[w] ? v / counts[w] : 0))
    const frequency = hits.map((h, w) => (counts[w] ? h / counts[w] : 0))
    const daysPerMonth = days.size / n
    const continuous = daysPerMonth >= CONTINUOUS_DAYS_PER_MONTH
    const maxFreq = Math.max(...frequency)
    const defaultWeekdays = continuous
      ? [0, 1, 2, 3, 4, 5, 6].filter((w) => frequency[w] > 0)
      : [0, 1, 2, 3, 4, 5, 6].filter((w) => maxFreq > 0 && frequency[w] >= maxFreq / 2)
    habits.set(category, {
      category,
      monthly: Math.round(sum.reduce((a, v) => a + v, 0) / n),
      perWeekday,
      frequency,
      daysPerMonth,
      continuous,
      defaultWeekdays: defaultWeekdays.length ? defaultWeekdays : [0, 1, 2, 3, 4, 5, 6],
    })
  }
  return { habits, fixed }
}

export interface CategorySettings {
  weekdays?: number[]
  timesPerMonth?: number
}

export interface CategoryPlan {
  category: string
  /** Total planejado para os dias do plano. */
  target: Cents
  continuous: boolean
  weekdays: number[]
  /** Ocasiões (só para gastos ocasionais) e valor de cada uma. */
  times: number
  size: Cents
}

export interface Plan {
  /** Total planejado por dia (mesma ordem de `days`). */
  totals: number[]
  /** Parte de cada categoria em cada dia. */
  parts: Map<string, number>[]
  /** Contas fixas previstas em cada dia. */
  fixedByDay: FixedCharge[][]
  categories: CategoryPlan[]
  /** Contas fixas colocadas em dias do plano. */
  fixedTotal: Cents
  /** Reserva das categorias fixas (fora do plano diário), no que ainda falta do mês. */
  blocks: { category: string; amount: Cents }[]
}

export interface PlanInput {
  budget: Cents
  days: ISODate[]
  habits: Map<string, CategoryHabit>
  fixed: FixedCharge[]
  essential: Set<string>
  settings?: Map<string, CategorySettings>
  /** Contas fixas que já caíram neste mês (não reserva de novo). */
  paidFixed?: Set<string>
  /** Categorias tratadas como gasto fixo: valor do mês reservado de uma vez, fora dos dias. */
  fixedCategories?: Set<string>
  /** Quanto já foi gasto neste mês em cada categoria fixa (ao replanejar o resto do mês). */
  spentInFixedCategories?: Map<string, number>
  /**
   * Valor de cada ocasião, vindo do plano do mês inteiro. Ao replanejar só o resto do mês, mantém o
   * tamanho das saídas e reduz a quantidade, em vez de transformar cada saída num valor que não serve.
   */
  occasionSize?: Map<string, number>
}

/** Distribui o orçamento pelos dias. A soma do plano é igual ao orçamento (se as contas fixas couberem nele). */
export function buildPlan({
  budget,
  days,
  habits,
  fixed,
  essential,
  settings,
  paidFixed,
  occasionSize,
  fixedCategories = new Set(),
  spentInFixedCategories,
}: PlanInput): Plan {
  const parts = days.map(() => new Map<string, number>())
  const fixedByDay: FixedCharge[][] = days.map(() => [])
  if (!days.length) return { totals: [], parts, fixedByDay, categories: [], fixedTotal: 0, blocks: [] }

  // 0. Categorias fixas: reserva o valor do mês (hábito + contas fixas dela), menos o que já foi gasto.
  const blocks: { category: string; amount: Cents }[] = []
  for (const category of fixedCategories) {
    const usual = (habits.get(category)?.monthly ?? 0) + fixed.filter((f) => f.category === category).reduce((a, f) => a + f.amount, 0)
    const amount = Math.max(0, usual - (spentInFixedCategories?.get(category) ?? 0))
    if (usual > 0) blocks.push({ category, amount })
  }
  const reserved = blocks.reduce((a, b) => a + b.amount, 0)

  // 1. Contas fixas no dia em que costumam cair (se já passou e ainda não caiu, no primeiro dia do plano).
  let fixedTotal = 0
  const firstDay = dayOfMonth(days[0])
  const lastDay = dayOfMonth(days[days.length - 1])
  for (const f of fixed) {
    if (paidFixed?.has(f.key) || f.day > lastDay || fixedCategories.has(f.category)) continue
    const index = f.day < firstDay ? 0 : days.findIndex((d) => dayOfMonth(d) === f.day)
    if (index < 0) continue
    fixedByDay[index].push(f)
    fixedTotal += f.amount
  }

  // 2. O que sobra vai para as categorias, cortando primeiro o que não é essencial.
  const variable = Math.max(0, budget - reserved - fixedTotal)
  const weekdays = days.map(weekdayOf)
  const variableHabits = new Map([...habits].filter(([c]) => !fixedCategories.has(c)))
  const profile = new Map([...variableHabits].map(([c, h]) => [c, h.perWeekday]))
  const factors = scaleFactors(variable, weekdays, profile, essential)
  const categories: CategoryPlan[] = []

  if (!factors) {
    // Sem histórico: tudo igual em todos os dias.
    days.forEach((_, i) => parts[i].set('none', variable / days.length))
  } else {
    for (const [category, habit] of variableHabits) {
      const usual = weekdays.reduce((a, w) => a + habit.perWeekday[w], 0)
      const target = usual * (essential.has(category) ? factors.kEss : factors.kRest)
      const chosen = settings?.get(category)?.weekdays?.length ? settings.get(category)!.weekdays! : habit.defaultWeekdays
      let eligible = days.map((_, i) => i).filter((i) => chosen.includes(weekdays[i]))
      if (!eligible.length) eligible = days.map((_, i) => i)

      if (habit.continuous) {
        // Um pouco nos dias escolhidos, na proporção do que costuma gastar em cada dia da semana.
        const weightOf = (i: number) => habit.perWeekday[weekdays[i]] || 0
        const total = eligible.reduce((a, i) => a + weightOf(i), 0)
        for (const i of eligible) parts[i].set(category, total > 0 ? (target * weightOf(i)) / total : target / eligible.length)
        categories.push({ category, target, continuous: true, weekdays: chosen, times: eligible.length, size: target / eligible.length })
      } else {
        // Algumas vezes no mês, valor cheio, espalhadas pelas semanas.
        const monthTimes = settings?.get(category)?.timesPerMonth ?? Math.max(1, Math.round(habit.daysPerMonth))
        const size = occasionSize?.get(category) ?? target / Math.max(1, Math.min(monthTimes, eligible.length))
        const times = target <= 0 ? 0 : Math.max(1, Math.min(eligible.length, Math.round(target / Math.max(size, 1))))
        for (let j = 0; j < times; j++) {
          const i = eligible[Math.floor(((j + 0.5) * eligible.length) / times)]
          parts[i].set(category, (parts[i].get(category) ?? 0) + target / times)
        }
        categories.push({ category, target, continuous: false, weekdays: chosen, times, size: times ? target / times : size })
      }
    }
  }

  const totals = days.map((_, i) => [...parts[i].values()].reduce((a, v) => a + v, 0) + fixedByDay[i].reduce((a, f) => a + f.amount, 0))
  return { totals, parts, fixedByDay, categories, fixedTotal, blocks }
}
