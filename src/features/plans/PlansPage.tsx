import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useState } from 'react'
import { Area, AreaChart, CartesianGrid, Legend, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Card, EmptyState, Field, PageHeader, buttonClass, inputClass } from '../../components/ui'
import { chartTheme } from '../../components/chartTheme'
import { db } from '../../db/db'
import { CURRENCIES, type Currency, type Plan, type PlanType } from '../../db/types'
import { averageMonthlyNet, currenciesInUse, excludeTransfers, inCurrency, monthlySummary, shiftMonth } from '../../lib/analytics'
import { formatDate, formatMoney, formatMoneyCompact, parseMoneyInput, todayISO } from '../../lib/format'
import { futureValue, monthsBetween, monthsToTarget, projection, requiredMonthly } from '../../lib/plans'

const TYPE_LABEL: Record<PlanType, string> = { purchase: 'Compra', investment: 'Investimento' }

export function PlansPage() {
  const plans = useLiveQuery(() => db.plans.toArray(), [])
  /** Sobra média por moeda, nos últimos 6 meses fechados (exclui o mês corrente, ainda incompleto). */
  const savings = useLiveQuery(async () => {
    const [transactions, categories, accounts] = await Promise.all([
      db.transactions.toArray(),
      db.categories.toArray(),
      db.accounts.toArray(),
    ])
    const current = todayISO().slice(0, 7)
    const from = shiftMonth(current, -6)
    const recent = excludeTransfers(transactions, categories).filter((t) => {
      const m = t.date.slice(0, 7)
      return m >= from && m < current
    })
    const currencies = currenciesInUse(accounts)
    const avgNet = new Map(
      currencies.map((c) => [c, averageMonthlyNet(monthlySummary(inCurrency(recent, accounts, c)))]),
    )
    return { currencies, avgNet }
  }, [])
  const avgNetFor = (c: Currency) => savings?.avgNet.get(c) ?? 0
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const selected = plans?.find((p) => p.id === selectedId) ?? plans?.[0]

  return (
    <>
      <PageHeader
        title="Planejamento"
        description="Metas de compra ou investimento, com projeção de aportes e rendimento."
      />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="grid content-start gap-6">
          <NewPlanForm
            currencies={savings?.currencies.length ? savings.currencies : ['BRL']}
            suggestedMonthly={(c) => Math.max(0, avgNetFor(c))}
            onCreated={setSelectedId}
          />
          {!!savings?.currencies.length && (
            <Card>
              <p className="text-sm text-stone-500">Sua sobra média (últimos 6 meses)</p>
              {savings.currencies.map((c) => (
                <p key={c} className="mt-1 text-xl font-semibold tabular-nums">
                  {formatMoney(avgNetFor(c), c)}
                </p>
              ))}
            </Card>
          )}
        </div>
        <div className="grid content-start gap-6 lg:col-span-2">
          {!plans?.length ? (
            <EmptyState>Crie seu primeiro planejamento ao lado.</EmptyState>
          ) : (
            <>
              <div className="flex flex-wrap gap-2">
                {plans.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => setSelectedId(p.id)}
                    className={`rounded-full border px-3 py-1 text-sm ${
                      p.id === selected?.id ? 'border-stone-900 bg-stone-900 text-white' : 'border-stone-300 bg-white'
                    }`}
                  >
                    {p.name}
                  </button>
                ))}
              </div>
              {selected && <PlanDetail plan={selected} avgNet={avgNetFor(selected.currency)} />}
            </>
          )}
        </div>
      </div>
    </>
  )
}

interface NewPlanFormProps {
  currencies: Currency[]
  suggestedMonthly: (currency: Currency) => number
  onCreated: (id: number) => void
}

function NewPlanForm({ currencies, suggestedMonthly: suggestFor, onCreated }: NewPlanFormProps) {
  const [chosenCurrency, setCurrency] = useState<Currency | null>(null)
  const currency = chosenCurrency ?? currencies[0]
  const suggestedMonthly = suggestFor(currency)
  const [name, setName] = useState('')
  const [type, setType] = useState<PlanType>('purchase')
  const [target, setTarget] = useState('')
  const [targetDate, setTargetDate] = useState('')
  const [initial, setInitial] = useState('')
  const [monthly, setMonthly] = useState('')
  const [rate, setRate] = useState('10')

  async function create() {
    if (!name.trim() || !target || !targetDate) return
    const id = await db.plans.add({
      name: name.trim(),
      type,
      currency,
      targetAmount: parseMoneyInput(target),
      targetDate,
      initialAmount: parseMoneyInput(initial || '0'),
      monthlyContribution: monthly ? parseMoneyInput(monthly) : suggestedMonthly,
      annualRate: (Number(rate.replace(',', '.')) || 0) / 100,
      createdAt: new Date().toISOString(),
    })
    setName('')
    setTarget('')
    setInitial('')
    setMonthly('')
    onCreated(id)
  }

  return (
    <Card title="Novo planejamento">
      <div className="grid gap-3">
        <Field label="Nome">
          <input className={inputClass} placeholder="Ex.: Carro, reserva de emergência" value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Tipo">
          <select className={inputClass} value={type} onChange={(e) => setType(e.target.value as PlanType)}>
            <option value="purchase">Compra</option>
            <option value="investment">Investimento</option>
          </select>
        </Field>
        <Field label="Moeda">
          <select className={inputClass} value={currency} onChange={(e) => setCurrency(e.target.value as Currency)}>
            {[...new Set([...currencies, ...CURRENCIES])].map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Meta">
            <input className={inputClass} inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} />
          </Field>
          <Field label="Até">
            <input type="date" className={inputClass} min={todayISO()} value={targetDate} onChange={(e) => setTargetDate(e.target.value)} />
          </Field>
          <Field label="Já tenho">
            <input className={inputClass} inputMode="decimal" value={initial} onChange={(e) => setInitial(e.target.value)} />
          </Field>
          <Field label="Rendimento (% a.a.)">
            <input className={inputClass} inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} />
          </Field>
        </div>
        <Field label="Aporte mensal">
          <input
            className={inputClass}
            inputMode="decimal"
            placeholder={suggestedMonthly ? `Sugestão: ${formatMoney(suggestedMonthly, currency)}` : ''}
            value={monthly}
            onChange={(e) => setMonthly(e.target.value)}
          />
        </Field>
        <button className={buttonClass} onClick={create}>
          Criar
        </button>
      </div>
    </Card>
  )
}

function PlanDetail({ plan, avgNet }: { plan: Plan; avgNet: number }) {
  const currency = plan.currency
  const months = Math.max(1, monthsBetween(todayISO(), plan.targetDate))
  const projected = futureValue(plan.initialAmount, plan.monthlyContribution, plan.annualRate, months)
  const needed = requiredMonthly(plan.targetAmount, plan.initialAmount, plan.annualRate, months)
  const eta = monthsToTarget(plan.targetAmount, plan.initialAmount, plan.monthlyContribution, plan.annualRate)
  const onTrack = projected >= plan.targetAmount
  const series = useMemo(
    () => projection(plan.initialAmount, plan.monthlyContribution, plan.annualRate, Math.max(months, eta ?? 0)),
    [plan, months, eta],
  )

  return (
    <Card>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold">{plan.name}</h2>
          <p className="text-sm text-stone-500">
            {TYPE_LABEL[plan.type]} · {formatMoney(plan.targetAmount, currency)} até {formatDate(plan.targetDate)} · {months} meses ·{' '}
            {(plan.annualRate * 100).toLocaleString('pt-BR')}% a.a.
          </p>
        </div>
        <button
          className="text-sm text-stone-500 underline hover:text-red-700"
          onClick={() => confirm(`Excluir "${plan.name}"?`) && db.plans.delete(plan.id)}
        >
          Excluir
        </button>
      </div>

      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <Metric label="Aporte atual" value={formatMoney(plan.monthlyContribution, currency)} />
        <Metric label="Aporte necessário" value={formatMoney(needed, currency)} />
        <Metric label="Projeção na data" value={formatMoney(projected, currency)} />
      </div>

      <p className={`mb-4 rounded-lg p-3 text-sm ${onTrack ? 'bg-emerald-50 text-emerald-900' : 'bg-amber-50 text-amber-900'}`}>
        {onTrack ? '✓ No ritmo: ' : '⚠ Abaixo da meta: '}
        {eta === null
          ? 'com o aporte atual a meta não é atingida.'
          : `com o aporte atual a meta é atingida em ${eta} ${eta === 1 ? 'mês' : 'meses'}.`}
        {needed > avgNet && avgNet > 0 && ` O aporte necessário é maior que sua sobra média (${formatMoney(avgNet, currency)}).`}
      </p>

      <div className="h-64">
        <ResponsiveContainer>
          <AreaChart data={series} margin={{ left: 8, right: 8 }}>
            <CartesianGrid vertical={false} stroke={chartTheme.grid} />
            <XAxis dataKey="month" {...chartTheme.axis} tickFormatter={(m) => `${m}m`} />
            <YAxis {...chartTheme.axis} width={72} tickFormatter={(v) => formatMoneyCompact(Number(v), currency)} />
            <Tooltip {...chartTheme.tooltip} formatter={(v) => formatMoney(Number(v), currency)} labelFormatter={(m) => `Mês ${m}`} />
            <Legend iconType="circle" wrapperStyle={chartTheme.legend} />
            <ReferenceLine y={plan.targetAmount} stroke={chartTheme.reference} strokeDasharray="4 4" label={{ value: 'Meta', fontSize: 12, fill: chartTheme.reference, position: 'insideTopLeft' }} />
            <Area type="monotone" dataKey="contributed" name="Aportado" stroke="var(--color-series-3)" fill="var(--color-series-3)" fillOpacity={0.15} strokeWidth={2} />
            <Area type="monotone" dataKey="balance" name="Saldo com rendimento" stroke="var(--color-series-1)" fill="var(--color-series-1)" fillOpacity={0.15} strokeWidth={2} />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </Card>
  )
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-stone-50 p-3">
      <p className="text-xs text-stone-500">{label}</p>
      <p className="mt-0.5 font-semibold tabular-nums">{value}</p>
    </div>
  )
}
