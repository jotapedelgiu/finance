import { describe, expect, it } from 'vitest'
import { type HistoryItem, buildPlan, learnHabits } from './plan'

/** Gera um mês de histórico: comida quase todo dia (mais na segunda), saídas em alguns sábados, passe todo dia 3. */
function history(months: string[]): HistoryItem[] {
  const items: HistoryItem[] = []
  for (const m of months) {
    const [y, mo] = m.split('-').map(Number)
    const last = new Date(y, mo, 0).getDate()
    let saturday = 0
    for (let d = 1; d <= last; d++) {
      const date = `${m}-${String(d).padStart(2, '0')}`
      const w = new Date(y, mo - 1, d).getDay()
      if (w !== 0) items.push({ date, cents: w === 1 ? 3000 : 800, category: 'food', key: w === 1 ? 'mercado|30' : 'padaria|8', label: 'Mercado' })
      if (w === 6 && saturday++ % 2 === 0) items.push({ date, cents: 4000, category: 'fun', key: 'bar|40', label: 'Bar' })
      if (d === 3) items.push({ date, cents: 9080, category: 'transport', key: 'navigo|91', label: 'Navigo' })
    }
  }
  return items
}

const months = ['2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10']
const { habits, fixed } = learnHabits(history(months), months)
const nov = Array.from({ length: 30 }, (_, i) => `2026-11-${String(i + 1).padStart(2, '0')}`)
const wd = (d: string) => new Date(`${d}T12:00:00Z`).getUTCDay()
const essential = new Set(['food', 'transport'])

describe('learnHabits', () => {
  it('reconhece a conta fixa (passe todo dia 3) e a tira dos hábitos', () => {
    expect(fixed).toEqual([{ key: 'navigo|91', label: 'Navigo', category: 'transport', amount: 9080, day: 3 }])
    expect(habits.has('transport')).toBe(false)
  })
  it('comida é contínua; saídas são ocasionais e no sábado', () => {
    expect(habits.get('food')!.continuous).toBe(true)
    expect(habits.get('food')!.defaultWeekdays).not.toContain(0) // domingo: nunca gasta com comida
    expect(habits.get('fun')!.continuous).toBe(false)
    expect(habits.get('fun')!.defaultWeekdays).toEqual([6])
    expect(habits.get('fun')!.daysPerMonth).toBeCloseTo(2.5, 0)
  })
})

describe('buildPlan', () => {
  const budget = 50000
  const plan = buildPlan({ budget, days: nov, habits, fixed, essential })

  it('a soma do plano é o orçamento', () => {
    expect(plan.totals.reduce((a, v) => a + v, 0)).toBeCloseTo(budget, 5)
  })
  it('o passe cai no dia 3', () => {
    expect(plan.fixedByDay[2].map((f) => f.label)).toEqual(['Navigo'])
  })
  it('lazer só em alguns sábados, com valor cheio; zero no resto da semana', () => {
    const funDays = nov.filter((_, i) => (plan.parts[i].get('fun') ?? 0) > 0)
    expect(funDays.every((d) => wd(d) === 6)).toBe(true)
    expect(funDays.length).toBeGreaterThanOrEqual(2)
    const tuesday = nov.findIndex((d) => wd(d) === 2)
    expect(plan.parts[tuesday].get('fun') ?? 0).toBe(0)
    const each = plan.categories.find((c) => c.category === 'fun')!.size
    expect(each).toBeGreaterThan(2000) // uma saída de verdade, não 5 €
  })
  it('respeita os dias escolhidos pelo usuário: lazer na sexta e no sábado, 4 vezes; sem comida no domingo', () => {
    const custom = buildPlan({
      budget,
      days: nov,
      habits,
      fixed,
      essential,
      settings: new Map([
        ['fun', { weekdays: [5, 6], timesPerMonth: 4 }],
        ['food', { weekdays: [1, 2, 3, 4, 5, 6] }],
      ]),
    })
    const funDays = nov.filter((_, i) => (custom.parts[i].get('fun') ?? 0) > 0)
    expect(funDays).toHaveLength(4)
    expect(funDays.every((d) => wd(d) === 5 || wd(d) === 6)).toBe(true)
    const sundays = nov.map((d, i) => [d, i] as const).filter(([d]) => wd(d) === 0)
    expect(sundays.every(([, i]) => (custom.parts[i].get('food') ?? 0) === 0)).toBe(true)
  })
  it('categoria fixa: valor do mês reservado de uma vez, fora dos dias (inclusive o passe)', () => {
    const withFixed = buildPlan({ budget, days: nov, habits, fixed, essential, fixedCategories: new Set(['transport']) })
    expect(withFixed.blocks).toEqual([{ category: 'transport', amount: 9080 }])
    expect(withFixed.fixedByDay.flat()).toEqual([]) // o passe não aparece em nenhum dia
    expect(withFixed.totals.reduce((a, v) => a + v, 0)).toBeCloseTo(budget - 9080, 5)
    // no meio do mês, com o passe já pago, não reserva de novo
    const rest = buildPlan({
      budget: 20000,
      days: nov.slice(18),
      habits,
      fixed,
      essential,
      fixedCategories: new Set(['transport']),
      spentInFixedCategories: new Map([['transport', 9080]]),
    })
    expect(rest.blocks).toEqual([{ category: 'transport', amount: 0 }])
    expect(rest.totals.reduce((a, v) => a + v, 0)).toBeCloseTo(20000, 5)
  })
  it('ao replanejar com pouco dinheiro, comida vem primeiro e as saídas diminuem em número, não em valor', () => {
    const rest = nov.slice(18) // 19 a 30
    const full = buildPlan({ budget, days: nov, habits, fixed, essential })
    const sizes = new Map(full.categories.filter((c) => !c.continuous).map((c) => [c.category, c.size]))
    const tight = buildPlan({ budget: 15000, days: rest, habits, fixed, essential, paidFixed: new Set(['navigo|91']), occasionSize: sizes })
    expect(tight.totals.reduce((a, v) => a + v, 0)).toBeCloseTo(15000, 5)
    expect(tight.fixedTotal).toBe(0) // passe já pago
    const fun = tight.categories.find((c) => c.category === 'fun')
    if (fun && fun.times > 0) expect(fun.size).toBeGreaterThan(sizes.get('fun')! * 0.5)
  })
})
