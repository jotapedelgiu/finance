import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Card, Field, PageHeader, buttonClass, inputClass, secondaryButtonClass } from '../../components/ui'
import { db } from '../../db/db'
import { type CategoryKind, LATE_PAYMENT_DAY } from '../../db/types'
import { applyRulesToUncategorized } from '../../lib/importer'

const KIND_LABEL: Record<CategoryKind, string> = {
  income: 'Receita',
  expense: 'Despesa',
  transfer: 'Transferência (não conta no resultado)',
}

export function CategoriesPage() {
  const categories = useLiveQuery(() => db.categories.orderBy('name').toArray(), [])
  const rules = useLiveQuery(() => db.rules.toArray(), [])

  const [name, setName] = useState('')
  const [kind, setKind] = useState<CategoryKind>('expense')
  const [color, setColor] = useState('#2a78d6')
  const [pattern, setPattern] = useState('')
  const [ruleCategory, setRuleCategory] = useState('')
  const [message, setMessage] = useState('')

  const categoryName = (id: number) => categories?.find((c) => c.id === id)?.name ?? '—'

  async function addCategory() {
    if (!name.trim()) return
    await db.categories.add({ name: name.trim(), kind, color })
    setName('')
  }

  async function addRule() {
    if (!pattern.trim() || !ruleCategory) return
    await db.rules.add({ pattern: pattern.trim(), categoryId: Number(ruleCategory) })
    setPattern('')
  }

  async function deleteCategory(id: number) {
    if (!confirm('Excluir a categoria? As transações dela ficarão sem categoria.')) return
    await db.transaction('rw', [db.categories, db.rules, db.transactions], async () => {
      await db.transactions.where('categoryId').equals(id).modify({ categoryId: undefined })
      await db.rules.where('categoryId').equals(id).delete()
      await db.categories.delete(id)
    })
  }

  return (
    <>
      <PageHeader title="Categorias e regras" description="Regras categorizam automaticamente as transações importadas pela descrição." />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Categorias">
          <ul className="mb-4 divide-y divide-stone-100">
            {categories?.map((c) => (
              <li key={c.id} className="flex items-center gap-3 py-2 text-sm">
                <span className="size-3 rounded-full" style={{ background: c.color }} />
                <span className="flex-1">{c.name}</span>
                {c.kind === 'expense' && (
                  <label
                    className="flex items-center gap-1.5 text-xs text-stone-500"
                    title={`Para contas pagas na virada do mês, como aluguel: pagamentos a partir do dia ${LATE_PAYMENT_DAY} contam para o mês seguinte nos gráficos por categoria.`}
                  >
                    <input
                      type="checkbox"
                      checked={!!c.monthlyBill}
                      onChange={(e) => db.categories.update(c.id, { monthlyBill: e.target.checked })}
                    />
                    conta mensal
                  </label>
                )}
                <span className="w-24 text-right text-xs text-stone-500">{KIND_LABEL[c.kind].split(' ')[0]}</span>
                <button className="text-stone-400 hover:text-red-700" onClick={() => deleteCategory(c.id)} aria-label={`Excluir ${c.name}`}>
                  ✕
                </button>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-end gap-3">
            <Field label="Nome">
              <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} />
            </Field>
            <Field label="Tipo">
              <select className={inputClass} value={kind} onChange={(e) => setKind(e.target.value as CategoryKind)}>
                {Object.entries(KIND_LABEL).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Cor">
              <input type="color" className="h-9 w-12" value={color} onChange={(e) => setColor(e.target.value)} />
            </Field>
            <button className={buttonClass} onClick={addCategory}>
              Adicionar
            </button>
          </div>
        </Card>

        <Card title="Regras de categorização">
          <ul className="mb-4 divide-y divide-stone-100">
            {rules?.map((r) => (
              <li key={r.id} className="flex items-center gap-3 py-2 text-sm">
                <span className="flex-1">
                  {r.amount !== undefined ? (
                    <>
                      gasto de exatamente <code className="rounded bg-stone-100 px-1">{(r.amount / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</code> → {categoryName(r.categoryId)}
                    </>
                  ) : (
                    <>
                      contém <code className="rounded bg-stone-100 px-1">{r.pattern}</code> → {categoryName(r.categoryId)}
                    </>
                  )}
                </span>
                <button className="text-stone-400 hover:text-red-700" onClick={() => db.rules.delete(r.id)} aria-label="Excluir regra">
                  ✕
                </button>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-end gap-3">
            <Field label="Descrição contém">
              <input className={inputClass} placeholder="ex.: mercado livre" value={pattern} onChange={(e) => setPattern(e.target.value)} />
            </Field>
            <Field label="Categoria">
              <select className={inputClass} value={ruleCategory} onChange={(e) => setRuleCategory(e.target.value)}>
                <option value="">Escolha…</option>
                {categories?.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </Field>
            <button className={buttonClass} onClick={addRule}>
              Adicionar
            </button>
          </div>
          <div className="mt-6 flex items-center gap-3 border-t border-stone-100 pt-4">
            <button
              className={secondaryButtonClass}
              onClick={async () => setMessage(`${await applyRulesToUncategorized()} transações categorizadas.`)}
            >
              Aplicar regras às transações sem categoria
            </button>
            {message && <span className="text-sm text-stone-600">{message}</span>}
          </div>
        </Card>
      </div>
    </>
  )
}
