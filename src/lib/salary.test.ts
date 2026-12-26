import { describe, expect, it } from 'vitest'
import type { Category, Transaction } from '../db/types'
import { benefitCategoryIds, incomeByMonth, monthlySpending, salaryCategoryIds, salarySeries } from './salary'

const categories = [
  { id: 1, name: 'Salário', kind: 'income', color: '' },
  { id: 2, name: 'CAF', kind: 'income', color: '' },
  { id: 3, name: 'Transferências', kind: 'transfer', color: '' },
] as Category[]
const tx = (date: string, amount: number, categoryId?: number) => ({ date, amount, categoryId, accountId: 1 }) as Transaction

describe('salário', () => {
  it('reconhece a categoria de salário pelo nome', () => {
    expect([...salaryCategoryIds(categories)]).toEqual([1])
  })

  it('soma só salários, mês a mês, com acumulado de 12 meses', () => {
    const txs = [
      tx('2025-11-27', 170000, 1), // fora da janela (dez/25 a nov/26)
      tx('2025-12-30', 174000, 1),
      tx('2026-01-29', 181866, 1),
      tx('2026-01-29', 13346, 2), // CAF não conta
      tx('2026-02-10', 50000, 3), // transferência não conta
      tx('2026-10-29', 202952, 1),
    ]
    const s = salarySeries(txs, salaryCategoryIds(categories), '2026-11-19')
    expect(s.months).toHaveLength(12)
    const avg = Math.round(558818 / 3)
    expect(s.months[0]).toEqual({ month: '2025-12', amount: 174000, cumulative: 174000, deviation: 174000 - avg, cumulativeDeviation: 174000 - avg })
    expect(s.months[1]).toMatchObject({ month: '2026-01', amount: 181866, cumulative: 355866, deviation: 181866 - avg })
    // mês passado sem salário conta como −média; o mês atual sem salário ainda não conta
    expect(s.months[2]).toMatchObject({ month: '2026-02', amount: 0, deviation: -avg })
    expect(s.months[11]).toEqual({ month: '2026-11', amount: 0, cumulative: 558818, deviation: null, cumulativeDeviation: null })
    expect(s.total).toBe(558818)
    expect(s.monthsPaid).toBe(3)
    expect(s.average).toBe(Math.round(558818 / 3))
    expect(s.last).toEqual({ date: '2026-10-29', amount: 202952 })
  })
})

describe('CAF junto com o salário', () => {
  it('reconhece a categoria do auxílio e soma por mês, sem misturar com o salário', () => {
    const ids = benefitCategoryIds(categories)
    expect([...ids]).toEqual([2])
    const txs = [
      tx('2026-01-29', 181866, 1), // salário: fora
      tx('2026-01-05', 13346, 2),
      tx('2026-01-20', 1000, 2),
      tx('2026-02-05', 13346, 2),
      tx('2026-02-08', 5000, 3), // transferência: fora
    ]
    const totals = incomeByMonth(txs, ids, ['2026-01', '2026-02', '2026-03'])
    expect(totals.get('2026-01')).toBe(14346)
    expect(totals.get('2026-02')).toBe(13346)
    expect(totals.get('2026-03')).toBe(0)
  })
})

describe('gasto mensal', () => {
  it('soma as saídas do mês, inclusive aluguel no mês de referência, sem transferências', () => {
    const cats = [
      { id: 1, name: 'Salário', kind: 'income', color: '' },
      { id: 2, name: 'Aluguel', kind: 'expense', color: '', monthlyBill: true },
      { id: 3, name: 'Transferências', kind: 'transfer', color: '' },
      { id: 4, name: 'Alimentação', kind: 'expense', color: '' },
    ] as Category[]
    const txs = [
      tx('2026-09-29', -86600, 2), // aluguel pago no fim de setembro → outubro
      tx('2026-10-05', -2000, 4),
      tx('2026-10-10', -5000, 3), // transferência não conta
      tx('2026-10-29', 202952, 1), // entrada não conta
      tx('2026-10-29', -84700, 2), // → novembro
    ]
    const spend = monthlySpending(txs, cats, ['2026-10', '2026-11'])
    expect(spend.get('2026-10')).toBe(88600)
    expect(spend.get('2026-11')).toBe(84700)
  })
})
