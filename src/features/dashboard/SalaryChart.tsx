import { useMemo } from 'react'
import { Bar, CartesianGrid, Cell, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { chartTheme } from '../../components/chartTheme'
import { Card } from '../../components/ui'
import type { Category, Currency, Transaction } from '../../db/types'
import { formatDate, formatMoney, formatMoneyCompact, formatMonth, todayISO } from '../../lib/format'
import { type SalaryMonth, benefitCategoryIds, incomeByMonth, monthlySpending, salaryCategoryIds, salarySeries } from '../../lib/salary'

const SALARY_COLOR = 'var(--color-series-1)'
// CAF empilhado sobre o salário, no mesmo matiz mais claro (é renda do mesmo tipo)
const BENEFIT_COLOR = 'var(--color-series-3)'
// Acima/abaixo da média: dois matizes opostos (azul/laranja), nunca vermelho/verde de "status".
const ABOVE_COLOR = 'var(--color-series-1)'
const BELOW_COLOR = 'var(--color-series-2)'
// Linha do acumulado na cor do texto, para não se confundir com as barras.
const LINE_COLOR = 'var(--color-stone-900)'
// Gasto na cor de "saiu" usada no resto do Painel.
const SPENDING_COLOR = 'var(--color-series-2)'

type SalaryRow = SalaryMonth & { spending: number; benefit: number; income: number }

interface Props {
  transactions: Transaction[]
  categories: Category[]
  currency: Currency
}

/** Só as entradas de salário: quanto caiu em cada mês, quanto ficou acima/abaixo da média e o acumulado de 12 meses. */
export function SalaryChart({ transactions, categories, currency }: Props) {
  const money = (c: number) => formatMoney(c, currency)
  const signed = (c: number) => `${c > 0 ? '+' : c < 0 ? '−' : ''}${formatMoney(Math.abs(c), currency)}`
  const today = todayISO()
  const salaryIds = useMemo(() => salaryCategoryIds(categories), [categories])
  const summary = useMemo(() => salarySeries(transactions, salaryIds, today), [transactions, salaryIds, today])
  // Cada mês com o gasto total ao lado da renda (salário + CAF), para comparar.
  const rows: SalaryRow[] = useMemo(() => {
    const monthKeys = summary.months.map((m) => m.month)
    const spend = monthlySpending(transactions, categories, monthKeys)
    const benefits = incomeByMonth(transactions, benefitCategoryIds(categories), monthKeys)
    return summary.months.map((m) => {
      const benefit = benefits.get(m.month) ?? 0
      return { ...m, spending: spend.get(m.month) ?? 0, benefit, income: m.amount + benefit }
    })
  }, [transactions, categories, summary])
  const hasBenefit = rows.some((r) => r.benefit > 0)
  const current = today.slice(0, 7)
  const completed = rows.filter((r) => r.month < current && r.amount > 0)
  const shortMonths = completed.filter((r) => r.spending > r.income).length
  const averageIncome = completed.length ? Math.round(completed.reduce((a, r) => a + r.income, 0) / completed.length) : 0
  const averageSpending = completed.length ? Math.round(completed.reduce((a, r) => a + r.spending, 0) / completed.length) : 0
  const names = categories.filter((c) => salaryIds.has(c.id)).map((c) => c.name)

  if (!salaryIds.size) {
    return (
      <Card title="Salário: últimos 12 meses">
        <p className="text-sm text-stone-500">
          Nenhuma categoria de salário encontrada. Coloque suas entradas de salário numa categoria de receita chamada “Salário” para ver este
          gráfico.
        </p>
      </Card>
    )
  }

  const counted = summary.months.filter((m) => m.deviation !== null)
  const best = counted.reduce<SalaryMonth | undefined>((a, m) => (!a || m.deviation! > a.deviation! ? m : a), undefined)
  const worst = counted.reduce<SalaryMonth | undefined>((a, m) => (!a || m.deviation! < a.deviation! ? m : a), undefined)

  const renderTooltip = (props: { active?: boolean; payload?: readonly { payload?: unknown }[] }) => {
    const m = props.active ? (props.payload?.[0]?.payload as SalaryRow | undefined) : undefined
    if (!m) return null
    const partial = m.month === current
    return (
      <div className="grid gap-1 rounded-lg border border-stone-200 bg-white p-3 text-xs shadow-lg">
        <span className="text-sm font-semibold">{formatMonth(m.month)}</span>
        {m.deviation === null ? (
          <span className="text-stone-500">O salário deste mês ainda não caiu</span>
        ) : (
          <>
            <Row label="Salário" value={money(m.amount)} />
            <Row label="Diferença do salário para a média" value={signed(m.deviation)} />
            <Row label="Acumulado vs. média" value={signed(m.cumulativeDeviation ?? 0)} />
            <Row label="Acumulado no período" value={money(m.cumulative)} />
          </>
        )}
        <span className="mt-1 border-t border-stone-100 pt-1" />
        <Row label={partial ? 'Gasto do mês (até agora)' : 'Gasto do mês'} value={money(m.spending)} />
        {hasBenefit && <Row label="CAF" value={money(m.benefit)} />}
        {m.amount > 0 && (
          <>
            {hasBenefit && <Row label="Renda (salário + CAF)" value={money(m.income)} />}
            <Row label={hasBenefit ? 'Renda − gasto' : 'Salário − gasto'} value={signed(m.income - m.spending)} />
          </>
        )}
      </div>
    )
  }

  return (
    <Card>
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-medium text-stone-600">Salário: últimos 12 meses</h2>
        <span className="text-xs text-stone-500">Só entradas da categoria {names.join(', ')}</span>
      </div>

      <div className="mb-5 flex flex-wrap gap-x-10 gap-y-3 text-sm">
        <Figure label={`Acumulado (${formatMonth(summary.months[0].month)} a ${formatMonth(current)})`} value={money(summary.total)} />
        <Figure label={`Média por mês (${summary.monthsPaid} salários)`} value={money(summary.average)} />
        {summary.last && <Figure label={`Último salário (${formatDate(summary.last.date)})`} value={money(summary.last.amount)} />}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="min-w-0">
          <p className="mb-2 text-xs text-stone-500">
            Quanto cada mês ficou acima ou abaixo da média
            {best && worst && (
              <>
                {' '}
                · melhor: <strong className="text-stone-700">{formatMonth(best.month)} ({signed(best.deviation!)})</strong> · pior:{' '}
                <strong className="text-stone-700">{formatMonth(worst.month)} ({signed(worst.deviation!)})</strong>
              </>
            )}
          </p>
          <div className="h-56">
            <ResponsiveContainer>
              <ComposedChart data={rows} margin={{ left: 8, right: 8 }} barCategoryGap="25%">
                <CartesianGrid vertical={false} stroke={chartTheme.grid} />
                <XAxis dataKey="month" tickFormatter={formatMonth} minTickGap={16} {...chartTheme.axis} />
                <YAxis tickFormatter={(v) => signed(Number(v)).replace(/,00/, '')} width={64} {...chartTheme.axis} />
                <Tooltip cursor={chartTheme.cursor} content={renderTooltip} />
                <ReferenceLine y={0} stroke={chartTheme.reference} />
                <Bar dataKey="deviation" maxBarSize={28} isAnimationActive={false}>
                  {summary.months.map((m) => (
                    <Cell
                      key={m.month}
                      fill={(m.deviation ?? 0) >= 0 ? ABOVE_COLOR : BELOW_COLOR}
                      // cantos arredondados só na ponta, longe do zero
                      radius={(m.deviation ?? 0) >= 0 ? ([4, 4, 0, 0] as never) : ([0, 0, 4, 4] as never)}
                    />
                  ))}
                </Bar>
                <Line
                  dataKey="cumulativeDeviation"
                  stroke={LINE_COLOR}
                  strokeWidth={2}
                  dot={{ r: 3, fill: LINE_COLOR, strokeWidth: 0 }}
                  connectNulls={false}
                  isAnimationActive={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-stone-600">
            <li className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-sm" style={{ background: ABOVE_COLOR }} />
              acima da média
            </li>
            <li className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-sm" style={{ background: BELOW_COLOR }} />
              abaixo da média
            </li>
            <li className="flex items-center gap-1.5">
              <span className="inline-block h-0.5 w-4 rounded" style={{ background: LINE_COLOR }} />
              diferença acumulada
            </li>
          </ul>
        </div>

        <div className="min-w-0">
          <p className="mb-2 text-xs text-stone-500">
            {hasBenefit ? 'Renda de cada mês (salário + CAF)' : 'Salário de cada mês'} vs. quanto você gastou
            {completed.length > 0 && (
              <>
                {' '}
                · gasto médio <strong className="text-stone-700">{money(averageSpending)}</strong>
                {shortMonths > 0 && (
                  <>
                    {' '}
                    · {hasBenefit ? 'a renda' : 'o salário'} não cobriu o gasto em{' '}
                    <strong className="text-stone-700">
                      {shortMonths} de {completed.length} meses
                    </strong>
                  </>
                )}
              </>
            )}
          </p>
          <div className="h-56">
            <ResponsiveContainer>
              <ComposedChart data={rows} margin={{ left: 8, right: 8 }} barCategoryGap="25%">
                <CartesianGrid vertical={false} stroke={chartTheme.grid} />
                <XAxis dataKey="month" tickFormatter={formatMonth} minTickGap={16} {...chartTheme.axis} />
                <YAxis tickFormatter={(v) => formatMoneyCompact(Number(v), currency)} width={64} {...chartTheme.axis} />
                <Tooltip cursor={chartTheme.cursor} content={renderTooltip} />
                <Bar dataKey="amount" name="Salário" stackId="income" fill={SALARY_COLOR} maxBarSize={28} isAnimationActive={false} />
                <Bar
                  dataKey="benefit"
                  name="CAF"
                  stackId="income"
                  fill={BENEFIT_COLOR}
                  radius={[4, 4, 0, 0]}
                  maxBarSize={28}
                  isAnimationActive={false}
                />
                <ReferenceLine y={averageIncome} stroke={LINE_COLOR} strokeDasharray="5 3" />
                <Line
                  dataKey="spending"
                  stroke={SPENDING_COLOR}
                  strokeWidth={2}
                  strokeDasharray="2 4"
                  strokeLinecap="round"
                  dot={{ r: 3, fill: SPENDING_COLOR, strokeWidth: 0 }}
                  activeDot={{ r: 5 }}
                  isAnimationActive={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-stone-600">
            <li className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-sm" style={{ background: SALARY_COLOR }} />
              salário
            </li>
            {hasBenefit && (
              <li className="flex items-center gap-1.5">
                <span className="size-2.5 rounded-sm" style={{ background: BENEFIT_COLOR }} />
                CAF
              </li>
            )}
            <li className="flex items-center gap-1.5">
              <span className="inline-block w-4 border-t-2 border-dotted" style={{ borderColor: SPENDING_COLOR }} />
              gasto do mês (com aluguel{rows.some((r) => r.month === current) ? '; o mês atual ainda está em andamento' : ''})
            </li>
            <li className="flex items-center gap-1.5">
              <span className="inline-block w-4 border-t-2 border-dashed" style={{ borderColor: LINE_COLOR }} />
              média da renda ({money(averageIncome)})
            </li>
          </ul>
        </div>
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

function Row({ label, value }: { label: string; value: string }) {
  return (
    <span className="flex justify-between gap-6">
      <span className="text-stone-600">{label}</span>
      <span className="font-medium tabular-nums">{value}</span>
    </span>
  )
}
