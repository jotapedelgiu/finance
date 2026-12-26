import { Field, inputClass } from '../../components/ui'
import type { ColumnMapping, DateFormat, DecimalSeparator } from '../../lib/csv/mapping'

interface Props {
  rows: string[][]
  mapping: ColumnMapping
  onChange: (m: ColumnMapping) => void
  onHeaderRowChange: (row: number) => void
}

export function MappingEditor({ rows, mapping, onChange, onHeaderRowChange }: Props) {
  const header = rows[mapping.headerRow] ?? []
  const set = <K extends keyof ColumnMapping>(key: K, value: ColumnMapping[K]) => onChange({ ...mapping, [key]: value })

  const columnSelect = (field: 'date' | 'description' | 'amount' | 'debit' | 'credit' | 'balance') => (
    <select className={inputClass} value={mapping[field]} onChange={(e) => set(field, Number(e.target.value))}>
      <option value={-1}>—</option>
      {header.map((h, i) => (
        <option key={i} value={i}>
          {i + 1}. {h || '(sem nome)'}
        </option>
      ))}
    </select>
  )

  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <Field label="Linha do cabeçalho">
        <select className={inputClass} value={mapping.headerRow} onChange={(e) => onHeaderRowChange(Number(e.target.value))}>
          {rows.slice(0, 100).map((r, i) => (
            <option key={i} value={i}>
              {i + 1}: {r.filter(Boolean).join(' | ').slice(0, 60)}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Data">
        {columnSelect('date')}
      </Field>
      <Field label="Descrição">
        {columnSelect('description')}
      </Field>
      <Field label="Formato do valor">
        <select
          className={inputClass}
          value={mapping.amountMode}
          onChange={(e) => set('amountMode', e.target.value as ColumnMapping['amountMode'])}
        >
          <option value="single">Uma coluna (com sinal)</option>
          <option value="split">Débito e crédito separados</option>
        </select>
      </Field>

      {mapping.amountMode === 'single' ? (
        <Field label="Valor">
          {columnSelect('amount')}
        </Field>
      ) : (
        <>
          <Field label="Débito (saídas)">
            {columnSelect('debit')}
          </Field>
          <Field label="Crédito (entradas)">
            {columnSelect('credit')}
          </Field>
        </>
      )}
      <Field label="Saldo (opcional)">{columnSelect('balance')}</Field>
      <Field label="Formato da data">
        <select className={inputClass} value={mapping.dateFormat} onChange={(e) => set('dateFormat', e.target.value as DateFormat)}>
          <option value="DD/MM/YYYY">DD/MM/AAAA</option>
          <option value="YYYY-MM-DD">AAAA-MM-DD</option>
          <option value="MM/DD/YYYY">MM/DD/AAAA</option>
        </select>
      </Field>
      <Field label="Separador decimal">
        <select
          className={inputClass}
          value={mapping.decimalSeparator}
          onChange={(e) => set('decimalSeparator', e.target.value as DecimalSeparator)}
        >
          <option value=",">Vírgula (1.234,56)</option>
          <option value=".">Ponto (1,234.56)</option>
        </select>
      </Field>
      <label className="flex items-center gap-2 self-end pb-2 text-sm">
        <input type="checkbox" checked={mapping.invertSign} onChange={(e) => set('invertSign', e.target.checked)} />
        Inverter sinal (fatura de cartão)
      </label>
    </div>
  )
}
