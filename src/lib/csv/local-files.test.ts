/**
 * Roda o pipeline de importação contra extratos reais colocados na raiz do projeto.
 * Esses arquivos estão no .gitignore (têm dados pessoais); sem eles o teste é pulado.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { defaultRuleList } from '../../db/defaults'
import type { Transaction } from '../../db/types'
import { referenceMonth } from '../analytics'
import { matchCategory } from '../categorize'
import { merchantKey } from '../text'
import { anchorFromRows, dailyBalances } from '../balance'
import { guessMapping, normalizeRows } from './mapping'
import { detectCurrency, detectHeaderRow, parseCsv } from './parse'

/** Quantos estabelecimentos (na ordem da tela "Categorizar") é preciso categorizar para cobrir `target` do volume. */
function clicksToCover(all: { description: string; amount: number }[], done: typeof all, target: number): number {
  const total = all.reduce((a, r) => a + Math.abs(r.amount), 0)
  let covered = done.reduce((a, r) => a + Math.abs(r.amount), 0)
  const doneSet = new Set(done)
  const groups = new Map<string, number>()
  for (const r of all) if (!doneSet.has(r)) groups.set(merchantKey(r.description), (groups.get(merchantKey(r.description)) ?? 0) + Math.abs(r.amount))
  let clicks = 0
  for (const v of [...groups.values()].sort((a, b) => b - a)) {
    if (covered / total >= target) break
    covered += v
    clicks++
  }
  return clicks
}

const files =readdirSync('.').filter((f) => f.toLowerCase().endsWith('.csv'))

describe.skipIf(files.length === 0)('extratos locais', () => {
  it.each(files)('%s importa sem linhas inválidas', (file) => {
    const rows = parseCsv(readFileSync(file, 'utf8').replace(/^﻿/, ''))
    const mapping = guessMapping(rows, detectHeaderRow(rows))
    const result = normalizeRows(rows, mapping)
    const net = result.valid.reduce((acc, r) => acc + r.amount, 0)
    console.info(file, {
      currency: detectCurrency(rows),
      mapping,
      valid: result.valid.length,
      invalid: result.invalid.length,
      ignored: result.ignored,
      net: net / 100,
      period: [result.valid[0]?.date, result.valid.at(-1)?.date],
    })
    expect(result.invalid.map((r) => `${r.line}: ${r.reason} — ${r.raw.join(',')}`)).toEqual([])
    expect(result.valid.length).toBeGreaterThan(0)

    // Aluguel (transferências grandes e recorrentes para a mesma pessoa): um por mês de referência.
    const rent = result.valid.filter((r) => /^to lucas neves/i.test(r.description) && r.amount <= -70000)
    if (rent.length) {
      const RENT = 99
      const months = rent.map((r) =>
        referenceMonth({ ...r, accountId: 1, categoryId: RENT } as unknown as Transaction, new Set([RENT])),
      )
      console.info(file, { rentMonths: months.join(' ') })
      expect(new Set(months).size).toBe(months.length) // nenhum mês com dois aluguéis
    }

    // Quanto o dicionário padrão categoriza sozinho (só informativo).
    const rules = defaultRuleList().map(([pattern], i) => ({ id: i, pattern, categoryId: i }))
    const hit = result.valid.filter((r) => matchCategory(r.description, rules) !== undefined)
    const volume = (rs: typeof hit) => rs.reduce((a, r) => a + Math.abs(r.amount), 0)
    console.info(file, {
      autoCategorized: `${hit.length}/${result.valid.length} transações`,
      byVolume: `${Math.round((100 * volume(hit)) / volume(result.valid))}%`,
      clicksFor90pct: clicksToCover(result.valid, hit, 0.9),
    })

    // Se o banco informa o saldo, o saldo diário reconstruído tem que bater com ele todo dia.
    const anchor = anchorFromRows(result.valid)
    if (anchor) {
      const txs = result.valid.map((r) => ({ ...r, accountId: 1 }) as unknown as Transaction)
      const series = dailyBalances(txs, anchor, result.valid[0].date, anchor.date)
      const byDate = new Map(series.map((p) => [p.date, p.balance]))
      const mismatches = result.valid.filter((r) => {
        const sameDay = result.valid.filter((o) => o.date === r.date).map((o) => o.balance)
        return !sameDay.includes(byDate.get(r.date))
      })
      console.info(file, { anchor, first: series[0], min: Math.min(...series.map((p) => p.balance)) / 100 })
      expect(mismatches.map((r) => r.line)).toEqual([])
    }
  })
})
