import type { Account, BalanceAnchor, Cents, ISODate, Transaction } from '../db/types'
import type { ParsedRow } from './csv/mapping'

/**
 * Deduz o saldo ao fim do último dia do extrato a partir da coluna de saldo do banco.
 *
 * A ordem das linhas dentro de um dia é ambígua (há bancos que listam do mais novo para
 * o mais antigo), então não basta pegar "a última linha". Para cada linha do dia, supomos
 * que ela foi a primeira: saldo inicial = saldo − valor; saldo final = inicial + soma do dia.
 * A hipótese certa é a que produz um saldo final que aparece em alguma linha do dia.
 */
export function anchorFromRows(rows: ParsedRow[]): BalanceAnchor | null {
  const withBalance = rows.filter((r) => r.balance !== undefined)
  if (!withBalance.length) return null
  const lastDate = withBalance.reduce((max, r) => (r.date > max ? r.date : max), withBalance[0].date)
  const day = rows.filter((r) => r.date === lastDate)
  const daySum = day.reduce((acc, r) => acc + r.amount, 0)
  const balances = new Set(day.flatMap((r) => (r.balance !== undefined ? [r.balance] : [])))

  for (const r of day) {
    if (r.balance === undefined) continue
    const end = r.balance - r.amount + daySum
    if (balances.has(end)) return { date: lastDate, balance: end }
  }
  return null
}

const DAY_MS = 86_400_000
const toUTC = (d: ISODate) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10))
const fromUTC = (ms: number): ISODate => new Date(ms).toISOString().slice(0, 10)

export interface DailyBalance {
  date: ISODate
  balance: Cents
}

/**
 * Saldo ao fim de cada dia entre `from` e `to` (inclusive) para uma conta:
 * saldo(d) = âncora + Σ transações em (âncora, d]  — ou − Σ em (d, âncora] para dias anteriores.
 */
export function dailyBalances(
  transactions: Transaction[],
  anchor: BalanceAnchor,
  from: ISODate,
  to: ISODate,
): DailyBalance[] {
  if (from > to) return []
  const netByDay = new Map<number, Cents>()
  for (const t of transactions) {
    const k = toUTC(t.date)
    netByDay.set(k, (netByDay.get(k) ?? 0) + t.amount)
  }

  const anchorMs = toUTC(anchor.date)
  const fromMs = toUTC(from)
  const toMs = toUTC(to)

  // Leva o saldo da âncora até o dia anterior a `from`.
  let balance = anchor.balance
  if (fromMs <= anchorMs) {
    for (let d = anchorMs; d >= fromMs; d -= DAY_MS) balance -= netByDay.get(d) ?? 0
  } else {
    for (let d = anchorMs + DAY_MS; d < fromMs; d += DAY_MS) balance += netByDay.get(d) ?? 0
  }

  const out: DailyBalance[] = []
  for (let d = fromMs; d <= toMs; d += DAY_MS) {
    balance += netByDay.get(d) ?? 0
    out.push({ date: fromUTC(d), balance })
  }
  return out
}

export interface BalanceSeries {
  /** Saldo ao fim do dia anterior a `days[0]` — o "começou com" do período. */
  opening: Cents
  days: DailyBalance[]
  /** Contas incluídas (as que têm âncora de saldo). */
  accountIds: Set<number>
}

/**
 * Saldo diário somado das contas com âncora, de `from` (ou da primeira transação)
 * até o último dia conhecido (nunca depois de `today`).
 */
export function combinedBalanceSeries(
  accounts: Account[],
  transactions: Transaction[],
  from: ISODate | '',
  today: ISODate,
): BalanceSeries | null {
  const byAccount = new Map<number, Transaction[]>()
  for (const t of transactions) {
    const list = byAccount.get(t.accountId)
    if (list) list.push(t)
    else byAccount.set(t.accountId, [t])
  }
  const relevant = accounts.filter((a) => a.balanceAnchor && byAccount.has(a.id))
  if (!relevant.length) return null

  const dates = relevant.flatMap((a) => [...byAccount.get(a.id)!.map((t) => t.date), a.balanceAnchor!.date])
  const first = dates.reduce((m, d) => (d < m ? d : m))
  const last = dates.reduce((m, d) => (d > m ? d : m))
  const start = from && from > first ? from : first
  const end = last > today ? today : last
  if (start > end) return null

  const total = new Map<ISODate, Cents>()
  for (const a of relevant) {
    for (const p of dailyBalances(byAccount.get(a.id)!, a.balanceAnchor!, start, end)) {
      total.set(p.date, (total.get(p.date) ?? 0) + p.balance)
    }
  }
  const days = [...total.entries()].map(([date, balance]) => ({ date, balance }))
  const accountIds = new Set(relevant.map((a) => a.id))
  const firstDayNet = transactions
    .filter((t) => accountIds.has(t.accountId) && t.date === days[0].date)
    .reduce((acc, t) => acc + t.amount, 0)
  return { opening: days[0].balance - firstDayNet, days, accountIds }
}
