import { describe, expect, it } from 'vitest'
import type { Transaction } from '../db/types'
import type { ParsedRow } from './csv/mapping'
import { buildHashes, findDuplicates } from './importer'

const row = (date: string, description: string, amount: number): ParsedRow => ({ line: 0, date, description, amount })
const existingFrom = (rows: ParsedRow[]) =>
  buildHashes(1, rows).map((hash, i) => ({ ...rows[i], accountId: 1, hash, id: i }) as unknown as Transaction)

describe('findDuplicates', () => {
  const fr = [
    row('2026-10-29', 'Paiement envoyé par ACME', 202952),
    row('2026-10-29', 'Franprix', -385),
    row('2026-10-29', 'Franprix', -385),
  ]

  it('reconhece o mesmo extrato em outro idioma', () => {
    const en = [
      row('2026-10-29', 'Payment from ACME', 202952),
      row('2026-10-29', 'Franprix', -385),
      row('2026-10-29', 'Franprix', -385),
    ]
    expect(findDuplicates(en, buildHashes(1, en), existingFrom(fr))).toEqual([true, true, true])
  })

  it('deixa entrar lançamentos novos, inclusive de mesmo valor no mesmo dia', () => {
    const next = [
      row('2026-10-29', 'Franprix', -385),
      row('2026-10-29', 'Franprix', -385),
      row('2026-10-29', 'Franprix', -385), // terceira compra igual: nova
      row('2026-10-29', 'Monoprix', -385), // mesmo valor, outra loja: nova
      row('2026-10-30', 'Bolt', -1200),
    ]
    expect(findDuplicates(next, buildHashes(1, next), existingFrom(fr))).toEqual([true, true, false, false, false])
  })
})
