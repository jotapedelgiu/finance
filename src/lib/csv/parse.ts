import Papa from 'papaparse'
import type { Currency } from '../../db/types'

/**
 * Lê o arquivo como UTF-8; se não for UTF-8 válido, cai para Windows-1252
 * (encoding comum em extratos de bancos brasileiros).
 */
export async function readFileText(file: File): Promise<string> {
  const buffer = await file.arrayBuffer()
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer).replace(/^﻿/, '')
  } catch {
    return new TextDecoder('windows-1252').decode(buffer)
  }
}

/** Faz o parse em linhas de células, com detecção automática de delimitador (`,` `;` tab…). */
export function parseCsv(text: string): string[][] {
  const result = Papa.parse<string[]>(text, { skipEmptyLines: 'greedy' })
  return result.data.map((row) => row.map((cell) => (cell ?? '').trim()))
}

const HEADER_HINT = /^(data|date|dt\b|descri|histori|lancamento|valor|amount|debito|credito)/

/**
 * Muitos bancos colocam linhas de cabeçalho (nome, agência, período) antes da tabela.
 * Retorna o índice da primeira linha que parece ser o cabeçalho das colunas.
 */
export function detectHeaderRow(rows: string[][]): number {
  const limit = Math.min(rows.length, 100)
  for (let i = 0; i < limit; i++) {
    const cells = rows[i]
      .map((c) =>
        c
          .normalize('NFD')
          .replace(/\p{Diacritic}/gu, '')
          .toLowerCase(),
      )
      .filter(Boolean)
    if (cells.length >= 2 && cells.filter((c) => HEADER_HINT.test(c)).length >= 2) return i
  }
  return 0
}

export function headerSignature(header: string[]): string {
  return header.map((h) => h.trim().toLowerCase()).join('|')
}


const CURRENCY_HINTS: [Currency, RegExp][] = [
  ['BRL', /R\$|\bBRL\b/],
  ['EUR', /€|\bEUR\b/],
  ['GBP', /£|\bGBP\b/],
  ['USD', /US\$|\bUSD\b|(?<![R])\$/],
]

/** Moeda mais citada no arquivo (símbolos nos valores ou códigos como "(EUR)"), ou `null`. */
export function detectCurrency(rows: string[][]): Currency | null {
  const text = rows.slice(0, 300).map((r) => r.join(' ')).join('\n')
  let best: Currency | null = null
  let bestCount = 0
  for (const [currency, re] of CURRENCY_HINTS) {
    const count = text.match(new RegExp(re.source, 'g'))?.length ?? 0
    if (count > bestCount) {
      best = currency
      bestCount = count
    }
  }
  return best
}
