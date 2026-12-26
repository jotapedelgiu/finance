import type { Cents, ISODate } from '../../db/types'
import { normalizeText } from '../text'

/** `D MMM YYYY` = mês por extenso ou abreviado, em pt/fr/en (ex.: "1 janv. 2026", "5 de março de 2026"). */
export type DateFormat = 'DD/MM/YYYY' | 'YYYY-MM-DD' | 'MM/DD/YYYY' | 'D MMM YYYY'
export type DecimalSeparator = ',' | '.'

/** Índices de coluna (−1 = não usada). Índices, não nomes, porque cabeçalhos podem se repetir ou estar vazios. */
export interface ColumnMapping {
  headerRow: number
  date: number
  description: number
  /** `single`: uma coluna de valor com sinal. `split`: colunas separadas de débito e crédito. */
  amountMode: 'single' | 'split'
  amount: number
  debit: number
  credit: number
  /** Saldo após o lançamento, se o banco informar (opcional). Usado para ancorar o saldo diário. */
  balance: number
  dateFormat: DateFormat
  decimalSeparator: DecimalSeparator
  /** Inverte o sinal (ex.: fatura de cartão em que compras vêm positivas). */
  invertSign: boolean
}

export interface ParsedRow {
  line: number
  date: ISODate
  description: string
  amount: Cents
  balance?: Cents
}

export interface InvalidRow {
  line: number
  reason: string
  raw: string[]
}

export interface NormalizeResult {
  valid: ParsedRow[]
  invalid: InvalidRow[]
  /** Linhas de saldo e afins, descartadas intencionalmente. */
  ignored: number
}

// Abreviações normalizadas (sem acento/ponto) → mês. Nomes completos casam pelo prefixo de 4 ou 3 letras.
const MONTH_NAMES: Record<string, number> = {
  jan: 1, janv: 1,
  fev: 2, fevr: 2, feb: 2,
  mar: 3, mars: 3,
  abr: 4, avr: 4, apr: 4,
  mai: 5, may: 5,
  jun: 6, juin: 6,
  jul: 7, juil: 7,
  ago: 8, aout: 8, aug: 8,
  set: 9, sep: 9, sept: 9,
  out: 10, oct: 10,
  nov: 11,
  dez: 12, dec: 12,
}

function monthFromName(name: string): number | undefined {
  const n = normalizeText(name).replace(/\./g, '')
  return MONTH_NAMES[n] ?? MONTH_NAMES[n.slice(0, 4)] ?? MONTH_NAMES[n.slice(0, 3)]
}

function buildISODate(year: number, month: number, day: number): ISODate | null {
  if (year < 1000 || year > 9999 || month < 1 || month > 12 || day < 1) return null
  if (day > new Date(year, month, 0).getDate()) return null
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

function parseTextualDate(value: string): ISODate | null {
  const text = normalizeText(value)
  // Dia primeiro: "1 janv. 2026", "1er mars 2026", "5 de março de 2026", "05-Mar-2026"
  const dayFirst = text.match(/^(\d{1,2})(?:er|º|st|nd|rd|th)?[\s-]+(?:de\s+)?([a-z.]+)[\s-]+(?:de\s+)?(\d{2,4})\b/)
  // Mês primeiro (inglês): "Sep 1, 2025", "September 1st, 2025"
  const monthFirst = text.match(/^([a-z.]+)\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{2,4})\b/)
  let parts: [day: string, monthName: string, yearText: string]
  if (dayFirst) parts = [dayFirst[1], dayFirst[2], dayFirst[3]]
  else if (monthFirst) parts = [monthFirst[2], monthFirst[1], monthFirst[3]]
  else return null
  const [day, monthName, yearText] = parts
  const month = monthFromName(monthName)
  if (!month) return null
  const year = yearText.length === 2 ? 2000 + Number(yearText) : Number(yearText)
  return buildISODate(year, month, Number(day))
}

export function parseDate(value: string, format: DateFormat): ISODate | null {
  if (format === 'D MMM YYYY') return parseTextualDate(value)
  const datePart = value.trim().split(/[\sT]/)[0]
  const parts = datePart.split(/[/.-]/)
  if (parts.length !== 3 || parts.some((p) => !/^\d+$/.test(p))) return null

  let [d, m, y] =
    format === 'YYYY-MM-DD'
      ? [parts[2], parts[1], parts[0]]
      : format === 'MM/DD/YYYY'
        ? [parts[1], parts[0], parts[2]]
        : [parts[0], parts[1], parts[2]]

  if (y.length === 2) y = `20${y}`
  if (y.length !== 4) return null
  return buildISODate(Number(y), Number(m), Number(d))
}

/** Converte "R$ -1.234,56", "(10,00)", "50,00 D", "1,234.56" etc. em centavos. */
export function parseAmount(value: string, decimal: DecimalSeparator): Cents | null {
  let s = value.trim()
  if (!s) return null
  let negative = false

  if (/^\(.*\)$/.test(s)) {
    negative = true
    s = s.slice(1, -1)
  }
  if (/\d\s*D$/i.test(s)) negative = true // sufixo D/C (débito/crédito)
  s = s.replace(/[^\d.,+-]/g, '')
  if (s.endsWith('-')) {
    negative = true
    s = s.slice(0, -1)
  }
  if (s.startsWith('-')) {
    negative = true
    s = s.slice(1)
  }
  s = s.replace(/^\+/, '')
  if (!/\d/.test(s)) return null

  s = decimal === ',' ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '')
  const n = Number(s)
  if (!Number.isFinite(n)) return null
  const cents = Math.round(n * 100)
  return negative && cents !== 0 ? -cents : cents
}

export function guessDecimalSeparator(samples: string[]): DecimalSeparator {
  let comma = 0
  let dot = 0
  for (const s of samples) {
    if (/,\d{1,2}(\D*)$/.test(s)) comma++
    else if (/\.\d{1,2}(\D*)$/.test(s)) dot++
  }
  return dot > comma ? '.' : ','
}

export function guessDateFormat(samples: string[]): DateFormat {
  const textual = samples.filter((s) => parseTextualDate(s) !== null).length
  if (samples.length && textual / samples.length >= 0.5) return 'D MMM YYYY'
  const parts = samples
    .map((s) => s.trim().split(/[\sT]/)[0].split(/[/.-]/))
    .filter((p) => p.length === 3)
  if (parts.length && parts.every((p) => p[0].length === 4)) return 'YYYY-MM-DD'
  if (parts.some((p) => Number(p[1]) > 12)) return 'MM/DD/YYYY'
  return 'DD/MM/YYYY'
}

const COLUMN_HINTS = {
  date: /^(data|date|dt\b)/,
  description: /(descri|histori|lancamento|memo|estabelecimento|title|titulo|detalhe)/,
  amount: /^(valor|amount|value|quantia|montant|argent|importe|betrag)/,
  debit: /(debito|saida|debit)/,
  credit: /(credito|entrada|credit)/,
  balance: /^(saldo|solde|balance)/,
}

function columnSamples(rows: string[][], headerRow: number, col: number, n = 30): string[] {
  return rows
    .slice(headerRow + 1, headerRow + 1 + n)
    .map((r) => r[col] ?? '')
    .filter(Boolean)
}

/** Sugere um mapeamento a partir dos nomes de coluna e do conteúdo das primeiras linhas. */
export function guessMapping(rows: string[][], headerRow: number): ColumnMapping {
  const header = (rows[headerRow] ?? []).map(normalizeText)
  const used = new Set<number>()
  const find = (re: RegExp) => {
    const i = header.findIndex((h, idx) => !used.has(idx) && re.test(h))
    if (i >= 0) used.add(i)
    return i
  }

  let date = find(COLUMN_HINTS.date)
  let amount = find(COLUMN_HINTS.amount)
  const debit = amount < 0 ? find(COLUMN_HINTS.debit) : -1
  const credit = amount < 0 ? find(COLUMN_HINTS.credit) : -1
  let description = find(COLUMN_HINTS.description)
  const balance = find(COLUMN_HINTS.balance)

  const width = Math.max(...rows.slice(headerRow, headerRow + 30).map((r) => r.length), 0)
  const unused = () => [...Array(width).keys()].filter((i) => !used.has(i))
  const mostly = (col: number, test: (s: string) => boolean) => {
    const s = columnSamples(rows, headerRow, col)
    return s.length > 0 && s.filter(test).length / s.length >= 0.8
  }

  if (date < 0) {
    date = unused().find((c) => mostly(c, (s) => parseDate(s, guessDateFormat([s])) !== null)) ?? -1
    if (date >= 0) used.add(date)
  }
  if (amount < 0 && (debit < 0 || credit < 0)) {
    amount = unused().find((c) => mostly(c, (s) => parseAmount(s, ',') !== null)) ?? -1
    if (amount >= 0) used.add(amount)
  }
  if (description < 0) {
    // A coluna de texto com o conteúdo mais longo em média.
    const avgLen = (c: number) => {
      const s = columnSamples(rows, headerRow, c)
      return s.reduce((acc, v) => acc + v.length, 0) / (s.length || 1)
    }
    description = unused().sort((a, b) => avgLen(b) - avgLen(a))[0] ?? -1
  }

  const split = amount < 0 && debit >= 0 && credit >= 0
  const amountSamples = split
    ? [...columnSamples(rows, headerRow, debit), ...columnSamples(rows, headerRow, credit)]
    : amount >= 0
      ? columnSamples(rows, headerRow, amount)
      : []

  return {
    headerRow,
    date,
    description,
    amountMode: split ? 'split' : 'single',
    amount,
    debit,
    credit,
    balance,
    dateFormat: guessDateFormat(date >= 0 ? columnSamples(rows, headerRow, date) : []),
    decimalSeparator: guessDecimalSeparator(amountSamples),
    invertSign: false,
  }
}

// Linhas de saldo/total que alguns bancos misturam às transações. "Total" só se for a descrição
// inteira: "TotalEnergies" (posto de gasolina) é uma compra de verdade.
const IGNORED_DESCRIPTIONS = /^(saldo\b|s a l d o\b|total$)/
const IGNORED_FIRST_CELL = /^(total|saldo|solde)\b/

/** Linha que encerra a tabela em extratos com várias seções (ex.: "---------" no Revolut). */
const isSectionEnd = (row: string[]) => /^[-=_]{3,}$/.test(row[0] ?? '')

const HTML_ENTITIES: Record<string, string> = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ' }

function decodeHtmlEntities(s: string): string {
  return s.replace(/&(#\d+|#x[\da-f]+|[a-z]+);/gi, (match, code: string) => {
    if (code[0] !== '#') return HTML_ENTITIES[code.toLowerCase()] ?? match
    const n = code[1] === 'x' || code[1] === 'X' ? parseInt(code.slice(2), 16) : Number(code.slice(1))
    return Number.isFinite(n) ? String.fromCodePoint(n) : match
  })
}

export function normalizeRows(rows: string[][], mapping: ColumnMapping): NormalizeResult {
  const result: NormalizeResult = { valid: [], invalid: [], ignored: 0 }
  const { date: dCol, description: descCol, decimalSeparator: dec } = mapping

  for (const [idx, raw] of rows.slice(mapping.headerRow + 1).entries()) {
    const line = mapping.headerRow + idx + 2
    if (isSectionEnd(raw)) break
    if (raw.every((c) => !c)) continue

    const description = decodeHtmlEntities(raw[descCol] ?? '')
      .replace(/\s+/g, ' ')
      .trim()
    if (IGNORED_DESCRIPTIONS.test(normalizeText(description)) || IGNORED_FIRST_CELL.test(normalizeText(raw[0] ?? ''))) {
      result.ignored++
      continue
    }

    const date = dCol >= 0 ? parseDate(raw[dCol] ?? '', mapping.dateFormat) : null
    if (!date) {
      result.invalid.push({ line, reason: 'Data inválida', raw })
      continue
    }

    let amount: Cents | null
    if (mapping.amountMode === 'split') {
      const debit = parseAmount(raw[mapping.debit] ?? '', dec)
      const credit = parseAmount(raw[mapping.credit] ?? '', dec)
      amount = debit === null && credit === null ? null : Math.abs(credit ?? 0) - Math.abs(debit ?? 0)
    } else {
      amount = parseAmount(raw[mapping.amount] ?? '', dec)
    }
    if (amount === null) {
      result.invalid.push({ line, reason: 'Valor inválido', raw })
      continue
    }
    if (mapping.invertSign) amount = -amount

    const balance = mapping.balance >= 0 ? parseAmount(raw[mapping.balance] ?? '', dec) : null
    result.valid.push({
      line,
      date,
      description: description || '(sem descrição)',
      amount,
      ...(balance !== null && { balance }),
    })
  }

  return result
}
