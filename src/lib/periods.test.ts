import { describe, expect, it } from 'vitest'
import type { Category, Transaction } from '../db/types'
import { OUTSIDE, cycleOf, paydayCandidates, paydaysOf } from './periods'

const categories = [
  { id: 1, name: 'Salário', kind: 'income', color: '' },
  { id: 2, name: 'CAF', kind: 'income', color: '' },
] as Category[]
const tx = (date: string, amount: number, description: string, categoryId?: number) =>
  ({ date, amount, description, categoryId, accountId: 1 }) as Transaction

// O mesmo salário aparece com descrições diferentes conforme o idioma do extrato.
const txs = [
  tx('2025-11-27', 173396, 'Payment from DOCTEUR ORDINATEUR FAMILY', 1),
  tx('2025-12-30', 173989, 'Payment from DOCTEUR ORDINATEUR FAMILY', 1),
  tx('2026-01-29', 181866, 'Paiement envoyé par DOCTEUR ORDINATEUR FAMILY', 1),
  tx('2026-02-26', 167401, 'Paiement envoyé par DOCTEUR ORDINATEUR FAMILY', 1),
  tx('2026-02-05', 11682, 'Paiement envoyé par CAF DES HAUTS DE SEINE', 2),
  tx('2026-03-05', 11682, 'Paiement envoyé par CAF DES HAUTS DE SEINE', 2),
]

describe('dias de pagamento', () => {
  it('a categoria Salário vem primeiro e junta o salário em francês e em inglês', () => {
    const [first] = paydayCandidates(txs, categories)
    expect(first.label).toBe('Categoria Salário')
    expect(paydaysOf(txs, first.merchant)).toEqual(['2025-11-27', '2025-12-30', '2026-01-29', '2026-02-26'])
  })

  it('pela descrição, só acha os pagamentos daquele idioma (por isso a categoria é o padrão)', () => {
    expect(paydaysOf(txs, 'paiement envoye par docteur ordinateur family')).toEqual(['2026-01-29', '2026-02-26'])
  })
})

describe('cycleOf', () => {
  const periodOf = cycleOf(['2026-01-29', '2026-02-26'], '2026-01-29')
  it('cada data fica no ciclo do último salário', () => {
    expect(periodOf('2026-02-10')).toBe('2026-01-29')
    expect(periodOf('2026-02-26')).toBe('2026-02-26')
  })
  it('datas antes do início do gráfico ficam fora de qualquer ciclo', () => {
    expect(periodOf('2025-09-10')).toBe(OUTSIDE)
  })
})
