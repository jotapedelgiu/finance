import { type ReactNode, useMemo } from 'react'
import { Bar, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { chartTheme } from '../../components/chartTheme'
import type { Category, Currency, Transaction } from '../../db/types'
import { type CategoryKey, breakdownByCategory } from '../../lib/analytics'
import { formatMoney, formatMoneyCompact } from '../../lib/format'
import type { PeriodFlow } from '../../lib/periods'

const UNCATEGORIZED_FILL = 'url(#uncategorized)'
// Cor de texto, não de série: a linha não pode ser confundida com uma categoria (ex.: Compras é azul).
const LINE_COLOR = 'var(--color-stone-900)'

interface Props {
  periods: PeriodFlow[]
  /** Rótulo curto (eixo) e longo (dica) de cada período. */
  shortLabel: (p: PeriodFlow) => string
  longLabel: (p: PeriodFlow) => string
  /** Transações das contas do fluxo; `keyOf` diz a que período cada uma pertence. */
  transactions: Transaction[]
  keyOf: (t: Transaction) => string
  categories: Category[]
  currency: Currency
  endLabel: string
  note?: ReactNode
}

interface Segment {
  key: CategoryKey
  name: string
  color: string
  total: number
}

/**
 * Entrou e Saiu de cada período como duas pilhas, uma camada por categoria; a linha é o saldo no fim do período.
 */
export function PeriodFlowChart({ periods, shortLabel, longLabel, transactions, keyOf, categories, currency, endLabel, note }: Props) {
  const money = (c: number) => formatMoney(c, currency)

  const { rows, income, expense } = useMemo(() => {
    const byId = new Map(categories.map((c) => [c.id, c]))
    const keys = new Set(periods.map((p) => p.key))
    const breakdown = breakdownByCategory(
      transactions.filter((t) => keys.has(keyOf(t))),
      keyOf,
    )

    const segments = (side: 'income' | 'expense'): Segment[] => {
      const totals = new Map<CategoryKey, number>()
      for (const m of breakdown.values()) for (const [k, v] of m[side]) totals.set(k, (totals.get(k) ?? 0) + v)
      const rank = (s: Segment) => (s.key === 'none' ? 2 : byId.get(s.key)?.kind === 'transfer' ? 1 : 0)
      return [...totals.entries()]
        .map(([key, total]) => {
          const c = key === 'none' ? undefined : byId.get(key)
          return { key, total, name: c?.name ?? 'Sem categoria', color: c?.color ?? UNCATEGORIZED_FILL }
        })
        // Maiores na base; transferências e "sem categoria" no topo da pilha.
        .sort((a, b) => rank(a) - rank(b) || b.total - a.total)
    }

    const rows = periods.map((p) => {
      const m = breakdown.get(p.key)
      const row: Record<string, number | string> = { key: p.key, end: p.end }
      for (const [k, v] of m?.income ?? []) row[`in:${k}`] = v
      for (const [k, v] of m?.expense ?? []) row[`out:${k}`] = v
      return row
    })
    return { rows, income: segments('income'), expense: segments('expense') }
  }, [periods, transactions, keyOf, categories])

  const periodByKey = new Map(periods.map((p) => [p.key, p]))
  const legend = [...new Map([...expense, ...income].map((s) => [s.key, s])).values()]

  return (
    <div className="mb-6 min-w-[480px]">
      <div className="h-80">
        <ResponsiveContainer>
          <ComposedChart data={rows} barGap={4} margin={{ left: 8, right: 8 }}>
            <defs>
              <pattern id="uncategorized" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <rect width="6" height="6" fill="var(--color-stone-200)" />
                <line x1="0" y1="0" x2="0" y2="6" stroke="var(--color-stone-400)" strokeWidth="2" />
              </pattern>
            </defs>
            <CartesianGrid vertical={false} stroke={chartTheme.grid} />
            <XAxis dataKey="key" tickFormatter={(k) => shortLabel(periodByKey.get(String(k))!)} {...chartTheme.axis} />
            <YAxis tickFormatter={(v) => formatMoneyCompact(Number(v), currency)} width={72} {...chartTheme.axis} />
            <Tooltip
              cursor={chartTheme.cursor}
              content={({ active, label }) =>
                active && label ? (
                  <FlowTooltip
                    title={longLabel(periodByKey.get(String(label))!)}
                    row={rows.find((r) => r.key === label)!}
                    income={income}
                    expense={expense}
                    endLabel={endLabel}
                    money={money}
                  />
                ) : null
              }
            />
            {income.map((s) => (
              <Bar key={`in:${s.key}`} dataKey={`in:${s.key}` as string} name={s.name} stackId="in" fill={s.color} stroke="var(--color-white)" strokeWidth={1} maxBarSize={28} isAnimationActive={false} />
            ))}
            {expense.map((s) => (
              <Bar key={`out:${s.key}`} dataKey={`out:${s.key}` as string} name={s.name} stackId="out" fill={s.color} stroke="var(--color-white)" strokeWidth={1} maxBarSize={28} isAnimationActive={false} />
            ))}
            <Line
              dataKey="end"
              name={endLabel}
              stroke={LINE_COLOR}
              strokeWidth={2}
              dot={{ r: 4, fill: LINE_COLOR, stroke: 'var(--color-white)', strokeWidth: 2 }}
              isAnimationActive={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>

      <p className="mt-1 text-center text-xs text-stone-500">
        Barra da esquerda = entrou, barra da direita = saiu.{note && <> {note}</>}
      </p>
      <ul className="mt-3 flex flex-wrap justify-center gap-x-4 gap-y-1.5 text-xs text-stone-600">
        {legend.map((s) => (
          <li key={s.key} className="flex items-center gap-1.5">
            <Swatch color={s.color} />
            {s.name}
          </li>
        ))}
        <li className="flex items-center gap-1.5">
          <span className="inline-block h-0.5 w-4 rounded" style={{ background: LINE_COLOR }} />
          {endLabel}
        </li>
      </ul>
    </div>
  )
}

function Swatch({ color }: { color: string }) {
  const hatched = color === UNCATEGORIZED_FILL
  return (
    <span
      className="inline-block size-2.5 rounded-sm"
      style={
        hatched
          ? { background: 'repeating-linear-gradient(45deg, var(--color-stone-400) 0 2px, var(--color-stone-200) 2px 4px)' }
          : { background: color }
      }
    />
  )
}

interface TooltipProps {
  title: string
  row: Record<string, number | string>
  income: Segment[]
  expense: Segment[]
  endLabel: string
  money: (c: number) => string
}

function FlowTooltip({ title, row, income, expense, endLabel, money }: TooltipProps) {
  const side = (heading: string, prefix: string, segments: Segment[]) => {
    const items = segments
      .map((s) => ({ ...s, value: Number(row[`${prefix}:${s.key}`] ?? 0) }))
      .filter((s) => s.value > 0)
      .sort((a, b) => b.value - a.value)
    const total = items.reduce((a, s) => a + s.value, 0)
    return (
      <div>
        <div className="flex justify-between gap-6 font-medium">
          <span>{heading}</span>
          <span className="tabular-nums">{money(total)}</span>
        </div>
        {items.map((s) => (
          <div key={s.key} className="flex items-center justify-between gap-6 text-stone-600">
            <span className="flex items-center gap-1.5">
              <Swatch color={s.color} />
              {s.name}
            </span>
            <span className="tabular-nums">{money(s.value)}</span>
          </div>
        ))}
      </div>
    )
  }

  return (
    <div className="grid gap-2 rounded-lg border border-stone-200 bg-white p-3 text-xs shadow-lg">
      <div className="text-sm font-semibold">{title}</div>
      {side('Entrou', 'in', income)}
      {side('Saiu', 'out', expense)}
      <div className="flex justify-between gap-6 border-t border-stone-100 pt-2 font-medium">
        <span>{endLabel}</span>
        <span className="tabular-nums">{money(Number(row.end))}</span>
      </div>
    </div>
  )
}
