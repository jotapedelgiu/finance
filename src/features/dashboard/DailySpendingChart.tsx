import { useMemo, useState } from 'react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { chartTheme } from '../../components/chartTheme'
import { Card, secondaryButtonClass } from '../../components/ui'
import type { Category, Currency, Transaction } from '../../db/types'
import { monthlyBillIds } from '../../lib/analytics'
import { formatMoney, formatMoneyCompact, formatMonth, todayISO } from '../../lib/format'

const BAR_COLOR = 'var(--color-series-2)'
const WEEKDAYS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
const INITIALS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S']

interface Props {
  transactions: Transaction[]
  categories: Category[]
  currency: Currency
}

interface Day {
  day: number
  date: string
  weekdayIndex: number
  weekday: string
  future: boolean
  total: number
  items: Transaction[]
}

/** Quanto foi gasto em cada dia de um mês. Transferências entre contas suas não contam. */
export function DailySpendingChart({ transactions, categories, currency }: Props) {
  const money = (c: number) => formatMoney(c, currency)
  const transferIds = useMemo(() => new Set(categories.filter((c) => c.kind === 'transfer').map((c) => c.id)), [categories])
  const billIds = useMemo(() => monthlyBillIds(categories), [categories])
  const [hideBills, setHideBills] = useState(true)
  const today = todayISO()

  const spending = useMemo(
    () => transactions.filter((t) => t.amount < 0 && !(t.categoryId !== undefined && transferIds.has(t.categoryId))),
    [transactions, transferIds],
  )
  const months = useMemo(() => [...new Set(spending.map((t) => t.date.slice(0, 7)))].sort(), [spending])
  const [chosen, setChosen] = useState<string | null>(null)
  const month = chosen && months.includes(chosen) ? chosen : months[months.length - 1]
  const index = months.indexOf(month)

  const view = useMemo(() => {
    if (!month) return null
    const [y, m] = month.split('-').map(Number)
    const count = new Date(y, m, 0).getDate()
    const isBill = (t: Transaction) => t.categoryId !== undefined && billIds.has(t.categoryId)
    const inMonth = spending.filter((t) => t.date.startsWith(month))
    const days: Day[] = Array.from({ length: count }, (_, i) => {
      const date = `${month}-${String(i + 1).padStart(2, '0')}`
      const ofDay = inMonth.filter((t) => t.date === date)
      const items = (hideBills ? ofDay.filter((t) => !isBill(t)) : ofDay).sort((a, b) => a.amount - b.amount)
      const weekdayIndex = new Date(y, m - 1, i + 1).getDay()
      return {
        day: i + 1,
        date,
        weekdayIndex,
        weekday: WEEKDAYS[weekdayIndex],
        future: date > today,
        total: -items.reduce((a, t) => a + t.amount, 0),
        items,
      }
    })
    const total = days.reduce((a, d) => a + d.total, 0)
    const elapsed = days.filter((d) => !d.future).length // média só sobre os dias que já passaram
    return {
      days,
      total,
      elapsed,
      average: elapsed ? Math.round(total / elapsed) : 0,
      hiddenBills: hideBills ? -inMonth.filter(isBill).reduce((a, t) => a + t.amount, 0) : 0,
      maxDay: days.reduce((best, d) => (d.total > best.total ? d : best), days[0]),
    }
  }, [month, spending, hideBills, billIds, today])

  if (!month || !view) return null
  const { days, total, elapsed, average, hiddenBills, maxDay } = view

  return (
    <Card className="mb-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-sm font-medium text-stone-600">Gastos por dia</h2>
        <div className="flex items-center gap-2">
          <button className={`${secondaryButtonClass} px-2 py-1`} disabled={index <= 0} onClick={() => setChosen(months[index - 1])} aria-label="Mês anterior">
            ‹
          </button>
          <span className="w-20 text-center text-sm font-medium">{formatMonth(month)}</span>
          <button
            className={`${secondaryButtonClass} px-2 py-1`}
            disabled={index >= months.length - 1}
            onClick={() => setChosen(months[index + 1])}
            aria-label="Próximo mês"
          >
            ›
          </button>
        </div>
      </div>

      <div className="mb-4 flex flex-wrap items-end justify-between gap-x-8 gap-y-2 text-sm">
        <div className="flex flex-wrap gap-x-8 gap-y-2">
          <Figure label="Gasto no mês" value={money(total)} />
          <Figure label={`Média por dia${elapsed < days.length ? ` (${elapsed} dias até agora)` : ''}`} value={money(average)} />
          {maxDay.total > 0 && <Figure label={`Dia mais caro (${maxDay.day}/${month.slice(5)})`} value={money(maxDay.total)} />}
        </div>
        {billIds.size > 0 && (
          <label className="flex items-center gap-2 text-xs text-stone-500">
            <input type="checkbox" checked={hideBills} onChange={(e) => setHideBills(e.target.checked)} />
            Esconder contas mensais (aluguel){hideBills && hiddenBills > 0 && `: ${money(hiddenBills)} fora do gráfico`}
          </label>
        )}
      </div>

      <div className="h-64">
        <ResponsiveContainer>
          <BarChart data={days} margin={{ left: 8, right: 8 }} barCategoryGap="20%">
            <CartesianGrid vertical={false} stroke={chartTheme.grid} />
            <XAxis
              dataKey="day"
              interval={0}
              height={36}
              tick={(p: TickProps) => <DayTick {...p} days={days} />}
              tickLine={false}
              axisLine={false}
            />
            <YAxis tickFormatter={(v) => formatMoneyCompact(Number(v), currency)} width={64} {...chartTheme.axis} />
            <Tooltip
              cursor={chartTheme.cursor}
              content={({ active, payload }) => {
                const d = active ? (payload?.[0]?.payload as Day | undefined) : undefined
                return d ? <DayTooltip day={d} month={month} money={money} /> : null
              }}
            />
            <Bar dataKey="total" name="Gasto no dia" fill={BAR_COLOR} radius={[3, 3, 0, 0]} maxBarSize={22} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </Card>
  )
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-stone-500">{label}</p>
      <p className="text-lg font-semibold tabular-nums">{value}</p>
    </div>
  )
}

interface TickProps {
  x?: number | string
  y?: number | string
  payload?: { value?: unknown }
}

/** Rótulo do eixo: número do dia e inicial do dia da semana; fim de semana em destaque. */
function DayTick({ x = 0, y = 0, payload, days }: TickProps & { days: Day[] }) {
  const d = payload ? days[Number(payload.value) - 1] : undefined
  if (!d) return null
  const weekend = d.weekdayIndex === 0 || d.weekdayIndex === 6
  const fill = weekend ? 'var(--color-stone-900)' : 'var(--color-stone-500)'
  return (
    <g transform={`translate(${Number(x)},${Number(y)})`}>
      <text dy={12} textAnchor="middle" fontSize={11} fill={fill} fontWeight={weekend ? 700 : 400}>
        {d.day}
      </text>
      <text dy={25} textAnchor="middle" fontSize={10} fill={fill} fontWeight={weekend ? 700 : 400}>
        {INITIALS[d.weekdayIndex]}
      </text>
    </g>
  )
}

function DayTooltip({ day, month, money }: { day: Day; month: string; money: (c: number) => string }) {
  const MAX = 8
  return (
    <div className="grid max-w-72 gap-1.5 rounded-lg border border-stone-200 bg-white p-3 text-xs shadow-lg">
      <div className="flex justify-between gap-6 text-sm font-semibold">
        <span>
          {day.weekday}, {day.day}/{month.slice(5)}
        </span>
        <span className="tabular-nums">{money(day.total)}</span>
      </div>
      {day.items.length === 0 ? (
        <span className="text-stone-500">{day.future ? 'Ainda não chegou' : 'Nenhum gasto'}</span>
      ) : (
        <>
          {day.items.slice(0, MAX).map((t) => (
            <div key={t.id} className="flex justify-between gap-4 text-stone-600">
              <span className="truncate">{t.description}</span>
              <span className="tabular-nums">{money(-t.amount)}</span>
            </div>
          ))}
          {day.items.length > MAX && <span className="text-stone-500">+ {day.items.length - MAX} outras</span>}
        </>
      )}
    </div>
  )
}
