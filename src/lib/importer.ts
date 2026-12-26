import { db } from '../db/db'
import type { Cents, Transaction } from '../db/types'
import { anchorFromRows } from './balance'
import { findDuplicates } from './dedupe'
import { matchCategory } from './categorize'
import type { ParsedRow } from './csv/mapping'
import { matchText, merchantKey, normalizeText } from './text'

export interface ImportResult {
  importId: number
  imported: number
  duplicates: number
}

/**
 * Gera uma chave estável por transação. O sufixo `#n` diferencia lançamentos idênticos
 * legítimos no mesmo arquivo (ex.: dois cafés iguais no mesmo dia), para que reimportar
 * o mesmo extrato — ou um extrato com período sobreposto — não duplique nada.
 */
export function buildHashes(accountId: number, rows: ParsedRow[]): string[] {
  const seen = new Map<string, number>()
  return rows.map((r) => {
    const key = `${accountId}|${r.date}|${r.amount}|${normalizeText(r.description)}`
    const n = (seen.get(key) ?? 0) + 1
    seen.set(key, n)
    return `${key}#${n}`
  })
}

export { findDuplicates } from './dedupe'

export async function importTransactions(
  accountId: number,
  fileName: string,
  rows: ParsedRow[],
): Promise<ImportResult> {
  return db.transaction('rw', [db.transactions, db.imports, db.rules, db.accounts], async () => {
    const hashes = buildHashes(accountId, rows)
    const dates = rows.map((r) => r.date).sort()
    const sameAccountInRange = rows.length
      ? await db.transactions
          .where('accountId')
          .equals(accountId)
          .filter((t) => t.date >= dates[0] && t.date <= dates[dates.length - 1])
          .toArray()
      : []
    const duplicate = findDuplicates(rows, hashes, sameAccountInRange)
    const rules = await db.rules.toArray()

    const importId = await db.imports.add({
      accountId,
      fileName,
      importedAt: new Date().toISOString(),
      imported: 0,
      duplicates: 0,
    })

    const fresh: Omit<Transaction, 'id'>[] = []
    rows.forEach((r, i) => {
      if (duplicate[i]) return
      fresh.push({
        accountId,
        importId,
        date: r.date,
        description: r.description,
        amount: r.amount,
        categoryId: matchCategory(r.description, rules, r.amount),
        hash: hashes[i],
      })
    })

    await db.transactions.bulkAdd(fresh)
    const duplicates = rows.length - fresh.length
    await db.imports.update(importId, { imported: fresh.length, duplicates })

    // Atualiza a âncora de saldo se o extrato trouxer saldo e for o mais recente da conta.
    const anchor = anchorFromRows(rows)
    const account = await db.accounts.get(accountId)
    if (anchor && account && (!account.balanceAnchor || anchor.date >= account.balanceAnchor.date)) {
      await db.accounts.update(accountId, { balanceAnchor: anchor })
    }
    return { importId, imported: fresh.length, duplicates }
  })
}

/** Desfaz uma importação, removendo as transações que ela criou. */
export async function undoImport(importId: number): Promise<void> {
  await db.transaction('rw', [db.transactions, db.imports], async () => {
    await db.transactions.where('importId').equals(importId).delete()
    await db.imports.delete(importId)
  })
}

/** Aplica as regras às transações ainda sem categoria. Retorna quantas foram categorizadas. */
export async function applyRulesToUncategorized(): Promise<number> {
  return db.transaction('rw', [db.transactions, db.rules], async () => {
    const rules = await db.rules.toArray()
    const pending = await db.transactions.filter((t) => t.categoryId === undefined).toArray()
    let count = 0
    for (const t of pending) {
      const categoryId = matchCategory(t.description, rules, t.amount)
      if (categoryId !== undefined) {
        await db.transactions.update(t.id, { categoryId })
        count++
      }
    }
    return count
  })
}

export interface MerchantCategorized {
  merchant: string
  /** Quantas transações (incluindo a escolhida) receberam a categoria. */
  updated: number
}

/**
 * Aprende com uma escolha do usuário: grava (ou corrige) a regra do estabelecimento e
 * aplica a categoria a todas as transações dele — passadas e, via regra, futuras.
 */
export async function categorizeMerchant(description: string, categoryId: number): Promise<MerchantCategorized> {
  const merchant = merchantKey(description)
  return db.transaction('rw', [db.transactions, db.rules], async () => {
    const rule = (await db.rules.toArray()).find((r) => r.amount === undefined && matchText(r.pattern) === merchant)
    if (rule) await db.rules.update(rule.id, { categoryId })
    else await db.rules.add({ pattern: merchant, categoryId })

    const updated = await db.transactions
      .filter((t) => merchantKey(t.description) === merchant)
      .modify({ categoryId })
    return { merchant, updated }
  })
}

export interface AmountGroup {
  /** Valor gasto, positivo, em centavos. */
  amount: Cents
  count: number
  total: Cents
  /** Alguns estabelecimentos onde apareceu. */
  examples: string[]
}

/** Valores exatos de gasto que se repetem entre as transações ainda sem categoria (ex.: vários de 16,25 €). */
export function repeatedAmounts(transactions: Transaction[], minCount = 3): AmountGroup[] {
  const groups = new Map<number, { count: number; names: Map<string, number> }>()
  for (const t of transactions) {
    if (t.categoryId !== undefined || t.amount >= 0) continue
    const g = groups.get(-t.amount) ?? { count: 0, names: new Map() }
    g.count++
    g.names.set(t.description, (g.names.get(t.description) ?? 0) + 1)
    groups.set(-t.amount, g)
  }
  return [...groups.entries()]
    .filter(([, g]) => g.count >= minCount)
    .map(([amount, g]) => ({
      amount,
      count: g.count,
      total: amount * g.count,
      examples: [...g.names].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([name]) => name),
    }))
    .sort((a, b) => b.total - a.total)
}

/**
 * Classifica de uma vez os gastos SEM categoria de exatamente este valor, e grava uma regra por valor
 * para as próximas importações. Não mexe no que já tem categoria. Retorna quantas foram classificadas.
 */
export async function categorizeByAmount(amount: Cents, categoryId: number): Promise<number> {
  return db.transaction('rw', [db.transactions, db.rules], async () => {
    const existing = (await db.rules.toArray()).find((r) => r.amount === amount)
    if (existing) await db.rules.update(existing.id, { categoryId })
    else await db.rules.add({ pattern: '', categoryId, amount })
    return db.transactions.filter((t) => t.categoryId === undefined && t.amount === -amount).modify({ categoryId })
  })
}
