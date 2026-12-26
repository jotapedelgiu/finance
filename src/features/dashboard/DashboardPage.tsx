import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { chartTheme } from '../../components/chartTheme'
import { Card, CurrencySelect, EmptyState, PageHeader, Stat, inputClass } from '../../components/ui'
import { db } from '../../db/db'
import type { Currency, ISODate } from '../../db/types'
import {
  currenciesInUse,
  excludeTransfers,
  expenseByCategory,
  inCurrency,
  monthlyBillIds,
  referenceMonth,
  shiftMonth,
} from '../../lib/analytics'
import { combinedBalanceSeries } from '../../lib/balance'
import { formatDate, formatMoney, todayISO } from '../../lib/format'
import { monthOf, periodFlow } from '../../lib/periods'
import { BalanceChart, MissingBalance } from './BalanceChart'
import { DailySpendingChart } from './DailySpendingChart'
import { ExpensePie } from './ExpensePie'
import { FlowSection } from './FlowSection'
import { SalaryChart } from './SalaryChart'

const PERIODS = [
  { value: 3, label: 'Últimos 3 meses' },
  { value: 6, label: 'Últimos 6 meses' },
  { value: 12, label: 'Últimos 12 meses' },
  { value: 0, label: 'Todo o período' },
]

export function DashboardPage() {
  const transactions = useLiveQuery(() => db.transactions.toArray(), [])
  const categories = useLiveQuery(() => db.categories.toArray(), [])
  const accounts = useLiveQuery(() => db.accounts.toArray(), [])
  const [period, setPeriod] = useState(6)
  const [chosenCurrency, setCurrency] = useState<Currency | null>(null)
  const currencies = useMemo(() => currenciesInUse(accounts ?? []), [accounts])
  const currency = chosenCurrency && currencies.includes(chosenCurrency) ? chosenCurrency : (currencies[0] ?? 'BRL')

  const data = useMemo(() => {
    if (!transactions || !categories || !accounts) return null
    const today = todayISO()
    const from = period ? `${shiftMonth(today.slice(0, 7), -(period - 1))}-01` : ''
    const currencyAccounts = accounts.filter((a) => a.currency === currency)
    const currencyTransactions = inCurrency(transactions, accounts, currency)
    const inPeriod = currencyTransactions.filter((t) => !from || t.date >= from)

    const series = combinedBalanceSeries(currencyAccounts, currencyTransactions, from, today)
    const flows = series ? periodFlow(series, currencyTransactions, monthOf) : []

    // "Para onde vai" usa o mês de referência (aluguel pago em 30/07 é o de agosto).
    const monthlyBills = monthlyBillIds(categories)
    const fromMonth = from.slice(0, 7)
    const byReference = currencyTransactions.filter((t) => !fromMonth || referenceMonth(t, monthlyBills) >= fromMonth)

    // Média mensal: só meses completos (o mês atual ainda está em andamento e puxaria a média para baixo).
    const currentMonth = today.slice(0, 7)
    const spending = excludeTransfers(byReference, categories).filter((t) => t.amount < 0)
    const completed = spending.filter((t) => referenceMonth(t, monthlyBills) < currentMonth)
    const averageMonths = [...new Set(completed.map((t) => referenceMonth(t, monthlyBills)))].sort()

    const lastDates = new Map<number, ISODate>()
    for (const t of currencyTransactions) {
      if (t.date > (lastDates.get(t.accountId) ?? '')) lastDates.set(t.accountId, t.date)
    }

    return {
      today,
      from,
      currencyAccounts,
      currencyTransactions,
      series,
      flows,
      missing: currencyAccounts.filter((a) => !a.balanceAnchor && lastDates.has(a.id)),
      lastDates,
      income: inPeriod.filter((t) => t.amount > 0).reduce((a, t) => a + t.amount, 0),
      expense: -inPeriod.filter((t) => t.amount < 0).reduce((a, t) => a + t.amount, 0),
      // Transferências entre contas suas não são gasto: ficam fora do "para onde vai".
      byCategory: expenseByCategory(excludeTransfers(byReference, categories), categories),
      averageMonths,
      averageByCategory: expenseByCategory(completed, categories).map((c) => ({
        ...c,
        total: Math.round(c.total / Math.max(1, averageMonths.length)),
      })),
    }
  }, [transactions, categories, accounts, period, currency])

  if (transactions && !transactions.length) {
    return (
      <>
        <PageHeader title="Painel" />
        <EmptyState>
          Ainda não há dados. <Link to="/importar" className="underline">Importe seu primeiro extrato</Link>.
        </EmptyState>
      </>
    )
  }
  if (!data) return null

  const money = (c: number) => formatMoney(c, currency)
  const { series, flows } = data
  const topCategories = data.byCategory.slice(0, 8)

  return (
    <>
      <PageHeader
        title="Painel"
        actions={
          <div className="flex gap-2">
            <CurrencySelect currencies={currencies} value={currency} onChange={setCurrency} />
            <select className={inputClass} value={period} onChange={(e) => setPeriod(Number(e.target.value))}>
              {PERIODS.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>
        }
      />

      {series ? (
        <SummaryEquation
          startLabel={`Começou com (${formatDate(series.days[0].date)})`}
          endLabel={`Terminou com (${formatDate(series.days[series.days.length - 1].date)})`}
          start={series.opening}
          income={flows.reduce((a, f) => a + f.income, 0)}
          expense={flows.reduce((a, f) => a + f.expense, 0)}
          end={series.days[series.days.length - 1].balance}
          money={money}
        />
      ) : (
        <div className="mb-6 grid gap-4 sm:grid-cols-2">
          <Stat label="Entrou" value={money(data.income)} />
          <Stat label="Saiu" value={money(data.expense)} />
        </div>
      )}

      <MissingBalance accounts={data.missing} lastDates={data.lastDates} />

      {series && <BalanceChart series={series} currency={currency} />}

      <DailySpendingChart transactions={data.currencyTransactions} categories={categories ?? []} currency={currency} />

      <div className="grid gap-6">
        <FlowSection
          accounts={data.currencyAccounts}
          transactions={data.currencyTransactions}
          categories={categories ?? []}
          currency={currency}
          from={data.from}
          today={data.today}
        />

        <SalaryChart transactions={data.currencyTransactions} categories={categories ?? []} currency={currency} />

        <ExpensePie
          totals={data.byCategory}
          averages={data.averageByCategory}
          averageMonths={data.averageMonths}
          currency={currency}
        />

        <Card title="Para onde vai o dinheiro (gastos por categoria)">
          {topCategories.length === 0 ? (
            <p className="text-sm text-stone-500">Sem gastos no período.</p>
          ) : (
            <div style={{ height: 48 + topCategories.length * 36 }}>
              <ResponsiveContainer>
                <BarChart data={topCategories} layout="vertical" margin={{ left: 0, right: 16 }}>
                  <XAxis type="number" hide />
                  <YAxis type="category" dataKey="name" width={130} {...chartTheme.axis} />
                  <Tooltip cursor={chartTheme.cursor} {...chartTheme.tooltip} formatter={(v) => [money(Number(v)), 'Gasto']} />
                  <Bar dataKey="total" radius={[0, 4, 4, 0]} maxBarSize={18}>
                    {topCategories.map((c) => (
                      <Cell key={c.name} fill={c.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>
      </div>
    </>
  )
}

interface SummaryProps {
  startLabel: string
  endLabel: string
  start: number
  income: number
  expense: number
  end: number
  money: (c: number) => string
}

/** O período lido como um extrato: começou com + entrou − saiu = terminou com. */
function SummaryEquation({ startLabel, endLabel, start, income, expense, end, money }: SummaryProps) {
  const diff = income - expense
  return (
    <div className="mb-6">
      <div className="grid items-center gap-2 sm:grid-cols-[1fr_auto_1fr_auto_1fr_auto_1fr]">
        <Stat label={startLabel} value={money(start)} />
        <Operator>+</Operator>
        <Stat label="Entrou" value={money(income)} />
        <Operator>−</Operator>
        <Stat label="Saiu" value={money(expense)} />
        <Operator>=</Operator>
        <Stat label={endLabel} value={money(end)} />
      </div>
      <p className="mt-3 text-sm text-stone-600">
        {diff < 0
          ? `No período saiu ${money(-diff)} a mais do que entrou. Essa diferença veio do dinheiro que já estava na conta no começo do período (${money(start)}). Por isso o saldo caiu.`
          : diff > 0
            ? `No período entrou ${money(diff)} a mais do que saiu, e o saldo aumentou.`
            : 'No período entrou exatamente o que saiu.'}
      </p>
    </div>
  )
}

function Operator({ children }: { children: string }) {
  return <span className="text-center text-2xl font-light text-stone-400">{children}</span>
}
