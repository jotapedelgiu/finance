import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Card, EmptyState, PageHeader, inputClass } from '../../components/ui'
import { db } from '../../db/db'
import { formatDate, formatMoney, formatMonth } from '../../lib/format'
import { type MerchantCategorized, categorizeMerchant } from '../../lib/importer'
import { normalizeText } from '../../lib/text'

const PAGE_LIMIT = 500

export function TransactionsPage() {
  const transactions = useLiveQuery(() => db.transactions.orderBy('date').reverse().toArray(), [])
  const categories = useLiveQuery(() => db.categories.orderBy('name').toArray(), [])
  const accounts = useLiveQuery(() => db.accounts.toArray(), [])

  const [month, setMonth] = useState('')
  const [accountId, setAccountId] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('')
  const [search, setSearch] = useState('')
  const [learned, setLearned] = useState<MerchantCategorized | null>(null)

  async function changeCategory(description: string, id: number, value: string) {
    if (!value) {
      await db.transactions.update(id, { categoryId: undefined })
      setLearned(null)
      return
    }
    setLearned(await categorizeMerchant(description, Number(value)))
  }

  const months = useMemo(
    () => [...new Set((transactions ?? []).map((t) => t.date.slice(0, 7)))].sort().reverse(),
    [transactions],
  )

  const filtered = useMemo(() => {
    const q = normalizeText(search)
    return (transactions ?? []).filter(
      (t) =>
        (!month || t.date.startsWith(month)) &&
        (!accountId || t.accountId === Number(accountId)) &&
        (!categoryFilter ||
          (categoryFilter === 'none' ? t.categoryId === undefined : t.categoryId === Number(categoryFilter))) &&
        (!q || normalizeText(t.description).includes(q)),
    )
  }, [transactions, month, accountId, categoryFilter, search])

  const total = filtered.reduce((acc, t) => acc + t.amount, 0)
  const accountById = new Map((accounts ?? []).map((a) => [a.id, a]))
  const accountName = (id: number) => accountById.get(id)?.name ?? ''
  const currencyOf = (id: number) => accountById.get(id)?.currency ?? 'BRL'
  // Só soma quando tudo no filtro está na mesma moeda.
  const filterCurrencies = new Set(filtered.map((t) => currencyOf(t.accountId)))
  const totalLabel = filterCurrencies.size === 1 ? ` · saldo do filtro ${formatMoney(total, [...filterCurrencies][0])}` : ''

  if (transactions && !transactions.length) {
    return (
      <>
        <PageHeader title="Transações" />
        <EmptyState>
          Nenhuma transação. <Link to="/importar" className="underline">Importe um extrato</Link> para começar.
        </EmptyState>
      </>
    )
  }

  return (
    <>
      <PageHeader title="Transações" description={`${filtered.length} transações${totalLabel}`} />

      {learned && (
        <p className="mb-4 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">
          ✓ Categoria aplicada a {learned.updated} {learned.updated === 1 ? 'transação' : 'transações'} de “{learned.merchant}” e
          memorizada para as próximas importações.
        </p>
      )}

      <div className="mb-4 flex flex-wrap gap-3">
        <input className={inputClass} placeholder="Buscar descrição…" value={search} onChange={(e) => setSearch(e.target.value)} />
        <select className={inputClass} value={month} onChange={(e) => setMonth(e.target.value)}>
          <option value="">Todos os meses</option>
          {months.map((m) => (
            <option key={m} value={m}>
              {formatMonth(m)}
            </option>
          ))}
        </select>
        <select className={inputClass} value={accountId} onChange={(e) => setAccountId(e.target.value)}>
          <option value="">Todas as contas</option>
          {accounts?.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
        <select className={inputClass} value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
          <option value="">Todas as categorias</option>
          <option value="none">Sem categoria</option>
          {categories?.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>

      <Card className="overflow-x-auto p-0!">
        <table className="w-full text-sm">
          <thead className="text-left text-stone-500">
            <tr>
              <th className="px-4 py-3 font-normal">Data</th>
              <th className="font-normal">Descrição</th>
              <th className="font-normal">Conta</th>
              <th className="font-normal">Categoria</th>
              <th className="px-4 text-right font-normal">Valor</th>
            </tr>
          </thead>
          <tbody>
            {filtered.slice(0, PAGE_LIMIT).map((t) => (
              <tr key={t.id} className="border-t border-stone-100">
                <td className="px-4 py-2 whitespace-nowrap">{formatDate(t.date)}</td>
                <td className="max-w-sm truncate" title={t.description}>
                  {t.description}
                </td>
                <td className="whitespace-nowrap text-stone-500">{accountName(t.accountId)}</td>
                <td>
                  <select
                    className="rounded border-0 bg-transparent py-1 text-sm hover:bg-stone-100"
                    value={t.categoryId ?? ''}
                    onChange={(e) => void changeCategory(t.description, t.id, e.target.value)}
                  >
                    <option value="">Sem categoria</option>
                    {categories?.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </td>
                <td className={`px-4 text-right whitespace-nowrap tabular-nums ${t.amount >= 0 ? 'text-emerald-700' : ''}`}>
                  {formatMoney(t.amount, currencyOf(t.accountId))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {filtered.length > PAGE_LIMIT && (
          <p className="px-4 py-3 text-xs text-stone-500">Mostrando {PAGE_LIMIT} de {filtered.length}. Use os filtros para refinar.</p>
        )}
      </Card>
    </>
  )
}
