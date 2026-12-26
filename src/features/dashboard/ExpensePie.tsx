import { useState } from 'react'
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts'
import { chartTheme } from '../../components/chartTheme'
import { Card } from '../../components/ui'
import type { Currency } from '../../db/types'
import type { CategoryTotal } from '../../lib/analytics'
import { formatMoney, formatMonth } from '../../lib/format'

const MAX_SLICES = 7
const OTHERS_COLOR = '#8a8984' // mesma cor de "Outras despesas"

interface Slice {
  name: string
  color: string
  total: number
  percent: number
}

/** Fatias pequenas demais para ler viram "Outros", para a pizza ter no máximo MAX_SLICES + 1 fatias. */
function toSlices(totals: CategoryTotal[]): Slice[] {
  const sum = totals.reduce((a, c) => a + c.total, 0)
  if (!sum) return []
  // "Outras despesas" já é um "outros": entra no mesmo balde, para não haver dois cinzas parecidos.
  const isMisc = (c: CategoryTotal) => c.name === 'Outras despesas'
  const main = totals.filter((c) => !isMisc(c)).slice(0, MAX_SLICES)
  const rest = totals.filter((c) => !main.includes(c))
  const slices = main.map((c) => ({ name: c.name, color: c.color, total: c.total, percent: c.total / sum }))
  const restTotal = rest.reduce((a, c) => a + c.total, 0)
  if (restTotal > 0) {
    const names = rest.filter((c) => !isMisc(c)).map((c) => c.name)
    if (rest.some(isMisc)) names.push('diversos')
    slices.push({ name: `Outros (${names.join(', ')})`, color: OTHERS_COLOR, total: restTotal, percent: restTotal / sum })
  }
  return slices
}

const pct = (p: number) => `${(p * 100).toLocaleString('pt-BR', { maximumFractionDigits: p < 0.1 ? 1 : 0 })}%`

type View = 'total' | 'average'

interface Props {
  totals: CategoryTotal[]
  /** Gasto médio por mês, por categoria (só meses completos). */
  averages: CategoryTotal[]
  /** Meses usados na média (YYYY-MM, em ordem). */
  averageMonths: string[]
  currency: Currency
}

export function ExpensePie({ totals, averages, averageMonths, currency }: Props) {
  const [view, setView] = useState<View>('total')
  const shown = view === 'total' ? totals : averages
  const slices = toSlices(shown)
  const sum = shown.reduce((a, c) => a + c.total, 0)
  const money = (c: number) => formatMoney(c, currency)
  const n = averageMonths.length
  const range = n ? `${formatMonth(averageMonths[0])}${n > 1 ? ` a ${formatMonth(averageMonths[n - 1])}` : ''}` : ''

  return (
    <Card>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-sm font-medium text-stone-600">Divisão dos gastos</h2>
        <div className="flex rounded-lg border border-stone-300 p-0.5 text-xs" role="tablist" aria-label="Mostrar">
          {(
            [
              ['total', 'Total do período'],
              ['average', 'Média mensal'],
            ] as const
          ).map(([v, label]) => (
            <button
              key={v}
              role="tab"
              aria-selected={view === v}
              onClick={() => setView(v)}
              className={`rounded-md px-2.5 py-1 ${view === v ? 'bg-stone-900 text-white' : 'text-stone-600 hover:bg-stone-100'}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {view === 'average' && n > 0 && (
        <p className="mb-4 text-xs text-stone-500">
          Média de {n} {n === 1 ? 'mês completo' : 'meses completos'} ({range}). O mês atual fica de fora porque ainda não terminou.
        </p>
      )}
      {slices.length === 0 ? (
        <p className="text-sm text-stone-500">{view === 'average' ? 'Ainda não há um mês completo no período.' : 'Sem gastos no período.'}</p>
      ) : (
        <div className="grid items-center gap-6 md:grid-cols-[minmax(0,320px)_1fr]">
          <div className="relative mx-auto aspect-square w-full max-w-[320px]">
            <ResponsiveContainer>
              <PieChart>
                <Pie
                  data={slices}
                  dataKey="total"
                  nameKey="name"
                  innerRadius="58%"
                  outerRadius="100%"
                  paddingAngle={1}
                  stroke="var(--color-white)"
                  strokeWidth={2}
                  startAngle={90}
                  endAngle={-270}
                  isAnimationActive={false}
                >
                  {slices.map((s) => (
                    <Cell key={s.name} fill={s.color} />
                  ))}
                </Pie>
                <Tooltip
                  {...chartTheme.tooltip}
                  formatter={(v, _name, item) => [`${money(Number(v))} (${pct((item.payload as Slice).percent)})`, (item.payload as Slice).name]}
                />
              </PieChart>
            </ResponsiveContainer>
            {/* Total no centro da rosca */}
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-xs text-stone-500">{view === 'total' ? 'Total gasto' : 'Gasto médio por mês'}</span>
              <span className="text-lg font-semibold tabular-nums">{money(sum)}</span>
            </div>
          </div>

          <ul className="grid gap-2 text-sm">
            {slices.map((s) => (
              <li key={s.name} className="grid grid-cols-[auto_1fr_auto_auto] items-center gap-3">
                <span className="size-3 rounded-sm" style={{ background: s.color }} />
                <span className="truncate" title={s.name}>
                  {s.name}
                </span>
                <span className="text-right tabular-nums text-stone-500">
                  {money(s.total)}
                  {view === 'average' && <span className="text-xs">/mês</span>}
                </span>
                <span className="w-14 text-right font-semibold tabular-nums">{pct(s.percent)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  )
}
