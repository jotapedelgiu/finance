import type { Cents, Currency } from '../db/types'

const formatters = new Map<string, Intl.NumberFormat>()
function formatter(currency: Currency, compact: boolean): Intl.NumberFormat {
  const key = `${currency}${compact}`
  let f = formatters.get(key)
  if (!f) {
    f = new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency,
      ...(compact && { notation: 'compact', maximumFractionDigits: 1 }),
    })
    formatters.set(key, f)
  }
  return f
}

export const formatMoney = (cents: Cents, currency: Currency) => formatter(currency, false).format(cents / 100)
export const formatMoneyCompact = (cents: Cents, currency: Currency) => formatter(currency, true).format(cents / 100)

const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']

/** `2026-03` → `mar/26` */
export function formatMonth(month: string): string {
  const [y, m] = month.split('-')
  return `${MONTHS[Number(m) - 1]}/${y.slice(2)}`
}

/** `2026-03-15` → `15/03/2026` */
export function formatDate(iso: string): string {
  const [y, m, d] = iso.split('-')
  return `${d}/${m}/${y}`
}

/** Converte texto digitado ("1.234,56" ou "1234.56") em centavos. */
export function parseMoneyInput(value: string): Cents {
  const s = value.trim()
  const normalized = s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s
  const n = Number(normalized)
  return Number.isFinite(n) ? Math.round(n * 100) : 0
}

/** Data local de hoje em ISO (sem o deslocamento de fuso de `toISOString`). */
export function todayISO(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
