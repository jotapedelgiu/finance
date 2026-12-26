import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { chartTheme } from '../../components/chartTheme'
import { Card, Field, buttonClass, inputClass } from '../../components/ui'
import { db } from '../../db/db'
import type { Account, Currency, ISODate } from '../../db/types'
import type { BalanceSeries } from '../../lib/balance'
import { formatDate, formatMoney, formatMoneyCompact, parseMoneyInput } from '../../lib/format'

const shortDate = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`

export function BalanceChart({ series, currency }: { series: BalanceSeries; currency: Currency }) {
  const { min, max } = useMemo(
    () => ({
      min: series.days.reduce((m, p) => (p.balance < m.balance ? p : m)),
      max: series.days.reduce((m, p) => (p.balance > m.balance ? p : m)),
    }),
    [series],
  )

  return (
    <Card title="Quanto dinheiro havia na conta, dia a dia" className="mb-6">
      <div className="mb-4 flex flex-wrap gap-x-8 gap-y-2 text-sm">
        <Figure label={`Maior saldo (${formatDate(max.date)})`} value={formatMoney(max.balance, currency)} />
        <Figure label={`Menor saldo (${formatDate(min.date)})`} value={formatMoney(min.balance, currency)} />
      </div>
      <div className="h-64">
        <ResponsiveContainer>
          <AreaChart data={series.days} margin={{ left: 8, right: 8 }}>
            <CartesianGrid vertical={false} stroke={chartTheme.grid} />
            <XAxis dataKey="date" tickFormatter={shortDate} minTickGap={40} {...chartTheme.axis} />
            <YAxis tickFormatter={(v) => formatMoneyCompact(Number(v), currency)} width={72} {...chartTheme.axis} />
            <Tooltip
              {...chartTheme.tooltip}
              formatter={(v) => [formatMoney(Number(v), currency), 'Saldo']}
              labelFormatter={(d) => formatDate(String(d))}
            />
            {min.balance < 0 && <ReferenceLine y={0} stroke={chartTheme.reference} />}
            <Area
              type="monotone"
              dataKey="balance"
              stroke="var(--color-series-1)"
              fill="var(--color-series-1)"
              fillOpacity={0.15}
              strokeWidth={2}
              dot={false}
              activeDot={{ r: 4 }}
              isAnimationActive={false}
            />
          </AreaChart>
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

/** Contas sem saldo conhecido: pede para reimportar ou digitar o saldo de um dia. */
export function MissingBalance({ accounts, lastDates }: { accounts: Account[]; lastDates: Map<number, ISODate> }) {
  if (!accounts.length) return null
  return (
    <Card title="Falta o saldo de algumas contas" className="mb-6">
      <p className="mb-4 text-sm text-stone-500">
        O saldo de cada dia é calculado de trás para frente a partir do saldo final da conta.{' '}
        <Link to="/importar" className="underline">
          Reimporte o extrato
        </Link>{' '}
        (as transações não se repetem; o saldo é lido da coluna de saldo) ou digite o saldo de um dia:
      </p>
      <div className="grid gap-3">
        {accounts.map((a) => (
          <AnchorForm key={a.id} account={a} defaultDate={lastDates.get(a.id) ?? ''} />
        ))}
      </div>
    </Card>
  )
}

function AnchorForm({ account, defaultDate }: { account: Account; defaultDate: ISODate }) {
  const [date, setDate] = useState(defaultDate)
  const [value, setValue] = useState('')
  return (
    <div className="flex flex-wrap items-end gap-3">
      <span className="pb-2 text-sm font-medium">{account.name}</span>
      <Field label="Dia">
        <input type="date" className={inputClass} value={date} onChange={(e) => setDate(e.target.value)} />
      </Field>
      <Field label="Saldo no fim do dia">
        <input className={inputClass} inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} />
      </Field>
      <button
        className={buttonClass}
        disabled={!date || !value}
        onClick={() => db.accounts.update(account.id, { balanceAnchor: { date, balance: parseMoneyInput(value) } })}
      >
        Salvar
      </button>
    </div>
  )
}
