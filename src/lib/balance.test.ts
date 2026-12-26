import { describe, expect, it } from 'vitest'
import type { Transaction } from '../db/types'
import { anchorFromRows, combinedBalanceSeries, dailyBalances } from './balance'
import { cycleOf, monthOf, paydaysOf, periodFlow } from './periods'
import type { ParsedRow } from './csv/mapping'

const row = (date: string, amount: number, balance?: number): ParsedRow => ({ line: 0, date, description: '', amount, balance })
const tx = (date: string, amount: number) => ({ date, amount, accountId: 1 }) as Transaction

describe('anchorFromRows', () => {
  it('usa o saldo ao fim do último dia, em ordem crescente', () => {
    expect(anchorFromRows([row('2026-01-01', -100, 900), row('2026-01-02', -50, 850), row('2026-01-02', 200, 1050)])).toEqual({
      date: '2026-01-02',
      balance: 1050,
    })
  })

  it('funciona com extrato em ordem decrescente', () => {
    expect(anchorFromRows([row('2026-01-02', 200, 1050), row('2026-01-02', -50, 850), row('2026-01-01', -100, 900)])).toEqual({
      date: '2026-01-02',
      balance: 1050,
    })
  })

  it('retorna null sem coluna de saldo', () => {
    expect(anchorFromRows([row('2026-01-01', -100)])).toBeNull()
  })
})

describe('periodFlow', () => {
  it('fecha a conta: começou + entrou − saiu = terminou', () => {
    const txs = [tx('2026-01-10', 500), tx('2026-01-20', -300), tx('2026-02-05', -400), tx('2026-02-25', 100)]
    const account = { id: 1, name: 'x', currency: 'EUR', createdAt: '', balanceAnchor: { date: '2026-02-25', balance: 900 } } as const
    const series = combinedBalanceSeries([account], txs, '', '2026-12-31')!
    expect(series.opening).toBe(1000)
    expect(periodFlow(series, txs, monthOf)).toEqual([
      { key: '2026-01', from: '2026-01-10', to: '2026-01-31', start: 1000, income: 500, expense: 300, end: 1200 },
      { key: '2026-02', from: '2026-02-01', to: '2026-02-25', start: 1200, income: 100, expense: 400, end: 900 },
    ])
  })

  it('ciclos de salário a salário: o aluguel pago logo após o salário fica no mesmo ciclo', () => {
    const salary = (date: string) => ({ date, amount: 2000, accountId: 1, description: 'Paiement envoyé par ACME' }) as Transaction
    const rent = (date: string) => ({ date, amount: -800, accountId: 1, description: 'To Landlord' }) as Transaction
    const txs = [salary('2026-01-29'), rent('2026-01-30'), salary('2026-02-26'), rent('2026-03-02'), salary('2026-03-30'), rent('2026-03-31')]
    const account = { id: 1, name: 'x', currency: 'EUR', createdAt: '', balanceAnchor: { date: '2026-04-10', balance: 3600 } } as const
    const paydays = paydaysOf(txs, 'paiement envoye par acme')
    expect(paydays).toEqual(['2026-01-29', '2026-02-26', '2026-03-30'])
    const series = combinedBalanceSeries([account], txs, '2026-01-29', '2026-12-31')!
    const cycles = periodFlow(series, txs, cycleOf(paydays, '2026-01-29'))
    expect(cycles.map((c) => [c.from, c.to, c.income, c.expense])).toEqual([
      ['2026-01-29', '2026-02-25', 2000, 800],
      ['2026-02-26', '2026-03-29', 2000, 800], // aluguel pago em 02/03 ainda é do ciclo de 26/02
      ['2026-03-30', '2026-04-10', 2000, 800],
    ])
  })
})

describe('dailyBalances', () => {
  const txs = [tx('2026-01-01', -100), tx('2026-01-03', -50), tx('2026-01-03', 200)]

  it('reconstrói o saldo para trás e para frente a partir da âncora', () => {
    const anchor = { date: '2026-01-03', balance: 1050 }
    expect(dailyBalances(txs, anchor, '2025-12-31', '2026-01-04')).toEqual([
      { date: '2025-12-31', balance: 1000 },
      { date: '2026-01-01', balance: 900 },
      { date: '2026-01-02', balance: 900 },
      { date: '2026-01-03', balance: 1050 },
      { date: '2026-01-04', balance: 1050 },
    ])
  })

  it('dá o mesmo resultado com âncora antes do período', () => {
    const anchor = { date: '2025-12-31', balance: 1000 }
    expect(dailyBalances(txs, anchor, '2026-01-02', '2026-01-03').map((p) => p.balance)).toEqual([900, 1050])
  })
})
