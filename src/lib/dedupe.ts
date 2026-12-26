import type { Transaction } from '../db/types'
import type { ParsedRow } from './csv/mapping'

/**
 * Quais linhas do arquivo já existem na conta.
 * 1º passe: hash exato (mesma data, valor e descrição).
 * 2º passe, para o que sobrou: mesma data e mesmo valor, casando uma a uma. Cobre o mesmo extrato
 * exportado em outro idioma ("Paiement envoyé par X" × "Payment from X"). Só casa com transações
 * existentes que nenhuma outra linha já reivindicou, então lançamentos novos de mesmo valor no
 * mesmo dia continuam entrando.
 */
export function findDuplicates(rows: ParsedRow[], hashes: string[], existing: Transaction[]): boolean[] {
  const duplicate = rows.map(() => false)
  const unclaimed = new Map(existing.map((t) => [t.hash, t]))
  hashes.forEach((h, i) => {
    if (unclaimed.has(h)) {
      duplicate[i] = true
      unclaimed.delete(h)
    }
  })

  const leftovers = new Map<string, number>() // "data|valor" → quantas existentes ainda sem par
  for (const t of unclaimed.values()) {
    const k = `${t.date}|${t.amount}`
    leftovers.set(k, (leftovers.get(k) ?? 0) + 1)
  }
  rows.forEach((r, i) => {
    if (duplicate[i]) return
    const k = `${r.date}|${r.amount}`
    const n = leftovers.get(k) ?? 0
    if (n > 0) {
      duplicate[i] = true
      leftovers.set(k, n - 1)
    }
  })
  return duplicate
}
