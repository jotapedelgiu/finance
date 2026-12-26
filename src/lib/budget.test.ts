import { describe, expect, it } from 'vitest'
import type { Category, Transaction } from '../db/types'
import {
  ESSENTIAL_FLOOR,
  essentialIds,
  recentFinances,
  recentMonths,
  suggestBudget,
  scaleFactors,
} from './budget'

describe('scaleFactors', () => {
  // 2026-11-02 (seg) … 2026-11-08 (dom): uma semana completa
  const week = ['2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06', '2026-11-07', '2026-11-08']
  // categoria → média por dia, dom..sáb
  const profile = new Map<string, number[]>([
    ['food', [900, 2500, 1000, 1100, 1300, 1600, 1400]], // mercado pesa na segunda
    ['fun', [700, 600, 500, 300, 300, 300, 500]], // lazer sobe no fim de semana
  ])

  describe('scaleFactors: corte primeiro no que não é essencial', () => {
    const weekdays = week.map((d) => new Date(`${d}T12:00:00Z`).getUTCDay())
    // semana completa: comida habitual 9 800, lazer habitual 3 200 → total 13 000
    const essential = new Set(['food'])
    it('orçamento 20% abaixo: comida fica no piso de 90% e o lazer absorve o resto do corte', () => {
      const f = scaleFactors(10400, weekdays, profile, essential)!
      expect(f.kEss).toBeCloseTo(ESSENTIAL_FLOOR, 5)
      expect(f.kRest).toBeCloseTo((10400 - 0.9 * 9800) / 3200, 5) // ≈ 0,49
      expect(f.kEss * 9800 + f.kRest * 3200).toBeCloseTo(10400, 5)
    })
    it('corte pequeno: todos cortam igual, sem passar do piso', () => {
      const f = scaleFactors(12350, weekdays, profile, essential)! // 95%
      expect(f.kEss).toBeCloseTo(0.95, 5)
      expect(f.kRest).toBeCloseTo(0.95, 5)
    })
    it('orçamento folgado: sobe tudo na mesma proporção', () => {
      const f = scaleFactors(15600, weekdays, profile, essential)! // 120%
      expect(f.kEss).toBeCloseTo(1.2, 5)
      expect(f.kRest).toBeCloseTo(1.2, 5)
    })
    it('orçamento mínimo: as essenciais ficam com tudo e o resto é zerado', () => {
      const f = scaleFactors(3900, weekdays, profile, essential)!
      expect(f.kEss).toBeCloseTo(3900 / 9800, 5)
      expect(f.kRest).toBe(0)
    })
    it('sem perfil, não há fatores', () => {
      expect(scaleFactors(1000, weekdays, new Map(), essential)).toBeNull()
    })
  })
})

describe('renda, contas mensais e sugestão de orçamento', () => {
  const categories = [
    { id: 1, name: 'Salário', kind: 'income', color: '' },
    { id: 2, name: 'Aluguel', kind: 'expense', color: '', monthlyBill: true },
    { id: 3, name: 'Transferências', kind: 'transfer', color: '' },
  ] as Category[]
  const tx = (date: string, amount: number, categoryId?: number) => ({ date, amount, categoryId, accountId: 1 }) as Transaction
  const txs = [
    tx('2026-09-29', 200000, 1),
    tx('2026-10-29', 200000, 1),
    tx('2026-09-30', -80000, 2), // aluguel pago no fim do mês → vale para outubro
    tx('2026-10-29', -80000, 2),
    tx('2026-10-24', -4000, 2), // acerto pontual: a mediana ignora
    tx('2026-10-10', 50000, 3), // transferência não é renda
  ]
  it('usa só meses completos, ignora transferências e usa a mediana das contas mensais', () => {
    const f = recentFinances(txs, categories, '2026-11-18')
    expect(f.months).toBe(2)
    expect(f.income).toBe(200000)
    expect(f.bills).toBe(80000)
  })
  it('sugere renda − contas − poupança, arredondado a 10', () => {
    expect(suggestBudget({ income: 189900, bills: 86300 }, 10000)).toBe(94000) // 936 € → 940 €
  })
  it('lista os últimos meses completos', () => {
    expect(recentMonths('2026-11-18', 3)).toEqual(['2026-08', '2026-09', '2026-10'])
  })
})

describe('essentialIds', () => {
  const cats = [
    { id: 1, name: 'Alimentação', kind: 'expense', color: '' },
    { id: 2, name: 'Lazer', kind: 'expense', color: '' },
    { id: 3, name: 'Saúde', kind: 'expense', color: '' },
  ] as Category[]
  it('sem decisão do usuário, usa os nomes padrão', () => {
    expect([...essentialIds(cats)].sort()).toEqual([1, 3])
  })
  it('respeita o que o usuário marcou', () => {
    const marked = cats.map((c) => ({ ...c, essential: c.id === 2 })) as Category[]
    expect([...essentialIds(marked)]).toEqual([2])
  })
})
