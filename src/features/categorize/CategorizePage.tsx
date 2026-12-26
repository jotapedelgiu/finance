import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Card, EmptyState, PageHeader, buttonClass, inputClass } from '../../components/ui'
import { db } from '../../db/db'
import type { Currency } from '../../db/types'
import { formatDate, formatMoney } from '../../lib/format'
import { type AmountGroup, type MerchantCategorized, categorizeByAmount, categorizeMerchant, repeatedAmounts } from '../../lib/importer'
import { merchantKey } from '../../lib/text'

const LIMIT = 60

interface MerchantGroup {
  merchant: string
  example: string
  count: number
  /** Soma dos valores absolutos — quanto dinheiro passou por este estabelecimento. */
  volume: number
  net: number
  lastDate: string
  currency: Currency
}

export function CategorizePage() {
  const transactions = useLiveQuery(() => db.transactions.toArray(), [])
  const categories = useLiveQuery(() => db.categories.orderBy('name').toArray(), [])
  const accounts = useLiveQuery(() => db.accounts.toArray(), [])
  const [last, setLast] = useState<MerchantCategorized | null>(null)
  const [amountDone, setAmountDone] = useState('')
  const repeated = useMemo(() => (transactions ? repeatedAmounts(transactions) : []), [transactions])
  const dominantCurrency: Currency = accounts?.[0]?.currency ?? 'EUR'

  const data = useMemo(() => {
    if (!transactions || !accounts) return null
    const currencyOf = new Map(accounts.map((a) => [a.id, a.currency]))
    const groups = new Map<string, MerchantGroup>()
    let volumeTotal = 0
    let volumeDone = 0
    for (const t of transactions) {
      const abs = Math.abs(t.amount)
      volumeTotal += abs
      if (t.categoryId !== undefined) {
        volumeDone += abs
        continue
      }
      const key = merchantKey(t.description)
      const g = groups.get(key) ?? {
        merchant: key,
        example: t.description,
        count: 0,
        volume: 0,
        net: 0,
        lastDate: t.date,
        currency: currencyOf.get(t.accountId) ?? 'BRL',
      }
      g.count++
      g.volume += abs
      g.net += t.amount
      if (t.date > g.lastDate) g.lastDate = t.date
      groups.set(key, g)
    }
    const pending = [...groups.values()].sort((a, b) => b.volume - a.volume)
    return {
      pending,
      pendingCount: pending.reduce((a, g) => a + g.count, 0),
      progress: volumeTotal ? volumeDone / volumeTotal : 1,
    }
  }, [transactions, accounts])

  if (!data || !categories) return null

  const percent = Math.round(data.progress * 100)

  return (
    <>
      <PageHeader
        title="Categorizar"
        description="Escolha a categoria de cada estabelecimento uma vez: vale para todas as transações dele, inclusive as que você importar depois."
      />

      <Card className="mb-6">
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2 text-sm">
          <span>
            <strong className="text-lg">{percent}%</strong> do dinheiro movimentado já tem categoria
          </span>
          <span className="text-stone-500">
            {data.pendingCount} transações sem categoria, em {data.pending.length} estabelecimentos
          </span>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-stone-100" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-full rounded-full bg-series-3" style={{ width: `${percent}%` }} />
        </div>
      </Card>

      {repeated.length > 0 && categories && (
        <Card title="Valores que se repetem" className="mb-6">
          <p className="mb-3 text-sm text-stone-600">
            Gastos sem categoria com exatamente o mesmo valor, em lugares diferentes. Classifique todos de uma vez, e as próximas importações com
            esse valor entram na mesma categoria (se nenhuma regra por nome casar antes).
          </p>
          {amountDone && <p className="mb-3 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">✓ {amountDone}</p>}
          <ul className="divide-y divide-stone-100">
            {repeated.slice(0, 8).map((group) => (
              <AmountRow
                key={group.amount}
                group={group}
                categories={categories}
                currency={dominantCurrency}
                onApplied={(updated, name) =>
                  setAmountDone(
                    `${updated} ${updated === 1 ? 'gasto' : 'gastos'} de ${formatMoney(group.amount, dominantCurrency)} classificados como ${name}. As próximas importações com esse valor também.`,
                  )
                }
              />
            ))}
          </ul>
        </Card>
      )}

      {last && (
        <p className="mb-4 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">
          ✓ {last.updated} {last.updated === 1 ? 'transação' : 'transações'} de “{last.merchant}” categorizadas. As próximas
          vão entrar categorizadas automaticamente.
        </p>
      )}

      {data.pending.length === 0 ? (
        <EmptyState>
          Tudo categorizado. 🎉 <Link to="/" className="underline">Ver o painel</Link>
        </EmptyState>
      ) : (
        <Card className="overflow-x-auto p-0!">
          <table className="w-full text-sm">
            <thead className="text-left text-stone-500">
              <tr>
                <th className="px-4 py-3 font-normal">Estabelecimento</th>
                <th className="text-right font-normal">Vezes</th>
                <th className="text-right font-normal">Total</th>
                <th className="px-4 font-normal">Categoria</th>
              </tr>
            </thead>
            <tbody>
              {data.pending.slice(0, LIMIT).map((g) => (
                <tr key={g.merchant} className="border-t border-stone-100">
                  <td className="max-w-md px-4 py-2.5">
                    <div className="truncate font-medium" title={g.example}>
                      {g.example}
                    </div>
                    <div className="text-xs text-stone-500">última em {formatDate(g.lastDate)}</div>
                  </td>
                  <td className="text-right tabular-nums">{g.count}×</td>
                  <td className={`text-right tabular-nums ${g.net > 0 ? 'text-emerald-700' : ''}`}>{formatMoney(g.net, g.currency)}</td>
                  <td className="px-4">
                    <select
                      className={inputClass}
                      value=""
                      aria-label={`Categoria de ${g.example}`}
                      onChange={async (e) => setLast(await categorizeMerchant(g.example, Number(e.target.value)))}
                    >
                      <option value="" disabled>
                        Escolher…
                      </option>
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {data.pending.length > LIMIT && (
            <p className="px-4 py-3 text-xs text-stone-500">
              Mostrando os {LIMIT} estabelecimentos com mais dinheiro movimentado, de {data.pending.length}.
            </p>
          )}
        </Card>
      )}
    </>
  )
}

interface AmountRowProps {
  group: AmountGroup
  categories: { id: number; name: string }[]
  currency: Currency
  onApplied: (updated: number, categoryName: string) => void
}

function AmountRow({ group, categories, currency, onApplied }: AmountRowProps) {
  const [categoryId, setCategoryId] = useState('')
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
      <span className="w-28 text-lg font-semibold tabular-nums">{formatMoney(group.amount, currency)}</span>
      <span className="w-40 text-sm text-stone-600">
        {group.count}× · total {formatMoney(group.total, currency)}
      </span>
      <span className="min-w-0 flex-1 truncate text-xs text-stone-500" title={group.examples.join(', ')}>
        {group.examples.join(' · ')}
      </span>
      <select
        className={inputClass}
        value={categoryId}
        onChange={(e) => setCategoryId(e.target.value)}
        aria-label={`Categoria dos gastos de ${formatMoney(group.amount, currency)}`}
      >
        <option value="">Escolher…</option>
        {categories.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
      <button
        className={buttonClass}
        disabled={!categoryId}
        onClick={async () => {
          const updated = await categorizeByAmount(group.amount, Number(categoryId))
          onApplied(updated, categories.find((c) => c.id === Number(categoryId))?.name ?? '')
        }}
      >
        Classificar {group.count}
      </button>
    </li>
  )
}
