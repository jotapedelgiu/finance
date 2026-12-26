import Papa from 'papaparse'
import { db } from '../db/db'

/** Tabelas do banco, na ordem em que são gravadas no backup. */
const TABLES = ['accounts', 'transactions', 'categories', 'rules', 'imports', 'importProfiles', 'plans'] as const
type TableName = (typeof TABLES)[number]

export const BACKUP_FORMAT = 1

export interface Backup {
  format: number
  exportedAt: string
  tables: Record<TableName, unknown[]>
  /** Preferências deste navegador (orçamento do dia, modo salário/mês…). */
  prefs: Record<string, string>
}

const isPrefKey = (key: string) => key === 'flowMode' || key === 'paydaySource' || key === 'theme' || key.startsWith('dailyBudget:')

function readPrefs(): Record<string, string> {
  const prefs: Record<string, string> = {}
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      const value = key && isPrefKey(key) ? localStorage.getItem(key) : null
      if (key && value !== null) prefs[key] = value
    }
  } catch {
    // sem armazenamento: o backup sai só com os dados
  }
  return prefs
}

/** Tudo o que está no banco do navegador, num objeto serializável. */
export async function createBackup(): Promise<Backup> {
  const tables = {} as Backup['tables']
  for (const name of TABLES) tables[name] = await db.table(name).toArray()
  return { format: BACKUP_FORMAT, exportedAt: new Date().toISOString(), tables, prefs: readPrefs() }
}

export interface RestoreSummary {
  transactions: number
  categories: number
  rules: number
}

/** Valida o conteúdo de um arquivo de backup; lança um erro legível se não for um backup nosso. */
export function parseBackup(text: string): Backup {
  let data: Partial<Backup>
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error('O arquivo não é um backup válido (JSON ilegível).')
  }
  if (data.format !== BACKUP_FORMAT || !data.tables) {
    throw new Error('O arquivo não parece ser um backup deste app (ou é de uma versão incompatível).')
  }
  for (const name of TABLES) {
    if (!Array.isArray(data.tables[name])) throw new Error(`Backup incompleto: falta a tabela "${name}".`)
  }
  return data as Backup
}

/** Substitui TODOS os dados atuais pelos do backup. */
export async function restoreBackup(backup: Backup): Promise<RestoreSummary> {
  await db.transaction('rw', TABLES.map((n) => db.table(n)), async () => {
    for (const name of TABLES) {
      await db.table(name).clear()
      await db.table(name).bulkAdd(backup.tables[name])
    }
  })
  try {
    for (const [key, value] of Object.entries(backup.prefs ?? {})) if (isPrefKey(key)) localStorage.setItem(key, value)
  } catch {
    // preferências são opcionais
  }
  return {
    transactions: backup.tables.transactions.length,
    categories: backup.tables.categories.length,
    rules: backup.tables.rules.length,
  }
}

/** Todas as transações com conta e categoria por extenso — fácil de abrir no Excel ou de analisar. */
export async function transactionsCsv(): Promise<string> {
  const [transactions, categories, accounts] = await Promise.all([
    db.transactions.orderBy('date').toArray(),
    db.categories.toArray(),
    db.accounts.toArray(),
  ])
  const category = new Map(categories.map((c) => [c.id, c]))
  const account = new Map(accounts.map((a) => [a.id, a]))
  const rows = transactions.map((t) => ({
    data: t.date,
    conta: account.get(t.accountId)?.name ?? '',
    moeda: account.get(t.accountId)?.currency ?? '',
    descricao: t.description,
    valor: (t.amount / 100).toFixed(2),
    categoria: t.categoryId !== undefined ? (category.get(t.categoryId)?.name ?? '') : '',
    tipo_categoria: t.categoryId !== undefined ? (category.get(t.categoryId)?.kind ?? '') : '',
  }))
  return Papa.unparse(rows, { columns: ['data', 'conta', 'moeda', 'descricao', 'valor', 'categoria', 'tipo_categoria'] })
}

/** Baixa um texto como arquivo. O BOM no início faz o Excel abrir o CSV com os acentos certos. */
export function downloadText(filename: string, content: string, mime: string, bom = false) {
  const blob = new Blob([bom ? `﻿${content}` : content], { type: `${mime};charset=utf-8` })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
