import { useMemo, useState } from 'react'
import { Card, inputClass } from '../../components/ui'
import { type Account, type Category, type Currency, type ISODate, LATE_PAYMENT_DAY, type Transaction } from '../../db/types'
import { monthlyBillIds, referenceMonth } from '../../lib/analytics'
import { combinedBalanceSeries } from '../../lib/balance'
import { formatDate, formatMonth } from '../../lib/format'
import { type PeriodFlow, cycleOf, monthOf, paydayCandidates, paydaysOf, periodFlow } from '../../lib/periods'
import { PeriodFlowChart } from './PeriodFlowChart'
import { PeriodFlowTable } from './PeriodFlowTable'

type Mode = 'cycle' | 'month'

interface Props {
  accounts: Account[]
  transactions: Transaction[]
  categories: Category[]
  currency: Currency
  /** Início do período do painel (`''` = tudo). */
  from: ISODate | ''
  today: ISODate
}

const short = (d: ISODate) => `${d.slice(8, 10)}/${d.slice(5, 7)}`

// Preferências de visualização deste navegador (os dados também ficam só neste navegador).
function readPref(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}
function writePref(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {
    // sem armazenamento: vale só nesta sessão
  }
}

/** "Salário a salário" ou "Mês a mês": gráfico empilhado por categoria + tabela de fluxo. */
export function FlowSection({ accounts, transactions, categories, currency, from, today }: Props) {
  const [mode, setModeState] = useState<Mode>(() => (readPref('flowMode') === 'month' ? 'month' : 'cycle'))
  const [payday, setPaydayState] = useState<string | null>(() => readPref('paydaySource2'))
  const setMode = (m: Mode) => {
    setModeState(m)
    writePref('flowMode', m)
  }
  const setPayday = (p: string) => {
    setPaydayState(p)
    writePref('paydaySource2', p)
  }

  const candidates = useMemo(() => paydayCandidates(transactions, categories), [transactions, categories])
  const source = candidates.find((c) => c.merchant === payday) ?? candidates[0]
  const effectiveMode: Mode = source ? mode : 'month'

  const view = useMemo(() => {
    if (effectiveMode === 'cycle' && source) {
      const paydays = paydaysOf(transactions, source.merchant)
      // Começa no último salário antes do início do período, para o primeiro ciclo vir completo.
      const start = (from && [...paydays].reverse().find((p) => p <= from)) || paydays.find((p) => !from || p >= from) || from
      const series = combinedBalanceSeries(accounts, transactions, start, today)
      if (!series) return null
      const periodOf = cycleOf(paydays, series.days[0].date)
      const periods = periodFlow(series, transactions, periodOf)
      const last = periods[periods.length - 1]
      const inProgress = (p: PeriodFlow) => p === last
      return {
        series,
        periods,
        keyOf: (t: Transaction) => periodOf(t.date),
        shortLabel: (p: PeriodFlow) => `${short(p.from)} → ${inProgress(p) ? 'hoje' : short(p.to)}`,
        longLabel: (p: PeriodFlow) =>
          `Ciclo de ${formatDate(p.from)} a ${formatDate(p.to)}${inProgress(p) ? ' (em andamento)' : ''}`,
        rowLabel: (p: PeriodFlow) => (
          <>
            {short(p.from)} → {short(p.to)}
            {inProgress(p) && <div className="text-xs font-normal text-stone-500">em andamento</div>}
          </>
        ),
        note: 'Cada ciclo vai do dia em que o salário caiu até a véspera do próximo.',
        shifted: 0,
      }
    }

    const series = combinedBalanceSeries(accounts, transactions, from, today)
    if (!series) return null
    const periods = periodFlow(series, transactions, monthOf)
    const lastDay = series.days[series.days.length - 1].date
    const partial = (p: PeriodFlow) => p.to === lastDay && Number(lastDay.slice(8, 10)) < new Date(+lastDay.slice(0, 4), +lastDay.slice(5, 7), 0).getDate()
    // Contas mensais (aluguel) pagas na virada do mês contam no mês a que se referem.
    const bills = monthlyBillIds(categories)
    const keyOf = (t: Transaction) => referenceMonth(t, bills)
    return {
      series,
      periods,
      keyOf,
      shortLabel: (p: PeriodFlow) => (partial(p) ? `${formatMonth(p.key)} (até ${p.to.slice(8, 10)})` : formatMonth(p.key)),
      longLabel: (p: PeriodFlow) => (partial(p) ? `${formatMonth(p.key)} (até ${formatDate(p.to)})` : formatMonth(p.key)),
      rowLabel: (p: PeriodFlow) => (
        <>
          {formatMonth(p.key)}
          {partial(p) && <div className="text-xs font-normal text-stone-500">em andamento, até {formatDate(p.to)}</div>}
        </>
      ),
      note: `Contas mensais (como o aluguel) pagas a partir do dia ${LATE_PAYMENT_DAY} contam no mês seguinte, por isso a barra pode diferir um pouco da tabela.`,
      shifted: transactions.filter((t) => keyOf(t) !== t.date.slice(0, 7)).length,
    }
  }, [effectiveMode, source, transactions, accounts, categories, from, today])

  if (!view || !view.periods.length) return null
  const firstDay = view.series.days[0].date
  const lastDay = view.series.days[view.series.days.length - 1].date
  const flowTransactions = transactions.filter(
    (t) => view.series.accountIds.has(t.accountId) && t.date >= firstDay && t.date <= lastDay,
  )

  return (
    <Card className="overflow-x-auto">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-sm font-medium text-stone-600">{effectiveMode === 'cycle' ? 'Salário a salário' : 'Mês a mês'}</h2>
        <div className="flex flex-wrap items-center gap-3">
          {effectiveMode === 'cycle' && candidates.length > 1 && (
            <label className="flex items-center gap-2 text-xs text-stone-500">
              Ciclo começa quando cai
              <select className={`${inputClass} max-w-56 py-1 text-xs`} value={source!.merchant} onChange={(e) => setPayday(e.target.value)}>
                {candidates.slice(0, 6).map((c) => (
                  <option key={c.merchant} value={c.merchant}>
                    {c.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          {source && (
            <div className="flex rounded-lg border border-stone-300 p-0.5 text-xs" role="group" aria-label="Agrupar por">
              {(['cycle', 'month'] as const).map((m) => (
                <button
                  key={m}
                  onClick={() => setMode(m)}
                  aria-pressed={effectiveMode === m}
                  className={`rounded-md px-2.5 py-1 ${effectiveMode === m ? 'bg-stone-900 text-white' : 'text-stone-600 hover:bg-stone-100'}`}
                >
                  {m === 'cycle' ? 'Salário a salário' : 'Mês a mês'}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <PeriodFlowChart
        periods={view.periods}
        shortLabel={view.shortLabel}
        longLabel={view.longLabel}
        transactions={flowTransactions}
        keyOf={view.keyOf}
        categories={categories}
        currency={currency}
        endLabel={effectiveMode === 'cycle' ? 'Saldo antes do próximo salário' : 'Saldo no fim do mês'}
        note={effectiveMode === 'cycle' || view.shifted > 0 ? view.note : undefined}
      />
      <PeriodFlowTable
        periods={view.periods}
        currency={currency}
        periodHeader={effectiveMode === 'cycle' ? 'Ciclo' : 'Mês'}
        label={view.rowLabel}
      />
    </Card>
  )
}
