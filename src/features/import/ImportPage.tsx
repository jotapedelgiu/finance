import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Card, EmptyState, Field, PageHeader, buttonClass, inputClass, secondaryButtonClass } from '../../components/ui'
import { db } from '../../db/db'
import { type ColumnMapping, guessMapping, normalizeRows } from '../../lib/csv/mapping'
import { detectCurrency, detectHeaderRow, headerSignature, parseCsv, readFileText } from '../../lib/csv/parse'
import { CURRENCIES, type Currency } from '../../db/types'
import { formatDate, formatMoney } from '../../lib/format'
import { type ImportResult, importTransactions, undoImport } from '../../lib/importer'
import { BackupCard } from './BackupCard'
import { MappingEditor } from './MappingEditor'

export function ImportPage() {
  const accounts = useLiveQuery(() => db.accounts.toArray(), [])
  const history = useLiveQuery(() => db.imports.orderBy('importedAt').reverse().limit(20).toArray(), [])

  // null = usuário ainda não escolheu; usa a primeira conta existente, ou "nova" se não houver.
  const [accountId, setAccountId] = useState<number | 'new' | null>(null)
  const [newAccountName, setNewAccountName] = useState('')
  const [newAccountCurrency, setNewAccountCurrency] = useState<Currency>('BRL')
  const [detectedCurrency, setDetectedCurrency] = useState<Currency | null>(null)
  const [fileName, setFileName] = useState('')
  const [rows, setRows] = useState<string[][]>([])
  const [mapping, setMapping] = useState<ColumnMapping | null>(null)
  const [result, setResult] = useState<ImportResult | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const selectedAccount = accountId ?? accounts?.[0]?.id ?? 'new'
  const normalized = useMemo(() => (mapping ? normalizeRows(rows, mapping) : null), [rows, mapping])

  async function handleFile(file: File) {
    setError('')
    setResult(null)
    try {
      const parsed = parseCsv(await readFileText(file))
      if (parsed.length < 2) throw new Error('O arquivo não tem linhas suficientes.')
      const headerRow = detectHeaderRow(parsed)
      const profile = await db.importProfiles.where('signature').equals(headerSignature(parsed[headerRow])).first()
      const currency = detectCurrency(parsed)
      setDetectedCurrency(currency)
      if (currency) setNewAccountCurrency(currency)
      setRows(parsed)
      setFileName(file.name)
      // Perfis salvos antes de um campo existir não o têm: completa com a sugestão automática.
      setMapping({ ...guessMapping(parsed, headerRow), ...profile?.mapping, headerRow })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível ler o arquivo.')
    }
  }

  function changeHeaderRow(headerRow: number) {
    setMapping(guessMapping(rows, headerRow))
  }

  async function handleImport() {
    if (!mapping || !normalized?.valid.length) return
    setBusy(true)
    setError('')
    try {
      let accId = selectedAccount
      if (accId === 'new') {
        const name = newAccountName.trim()
        if (!name) throw new Error('Dê um nome para a nova conta.')
        accId = await db.accounts.add({ name, currency: newAccountCurrency, createdAt: new Date().toISOString() })
        setAccountId(accId)
      }
      const res = await importTransactions(accId, fileName, normalized.valid)

      // Lembra o mapeamento para o próximo extrato com o mesmo layout.
      const signature = headerSignature(rows[mapping.headerRow])
      const existing = await db.importProfiles.where('signature').equals(signature).first()
      const profile = { signature, mapping, updatedAt: new Date().toISOString() }
      if (existing) await db.importProfiles.update(existing.id, profile)
      else await db.importProfiles.add(profile)

      setResult(res)
      setRows([])
      setMapping(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Falha ao importar.')
    } finally {
      setBusy(false)
    }
  }

  const accountName = (id: number) => accounts?.find((a) => a.id === id)?.name ?? '—'
  const existingAccount = selectedAccount === 'new' ? undefined : accounts?.find((a) => a.id === selectedAccount)
  const previewCurrency = existingAccount?.currency ?? newAccountCurrency
  const currencyMismatch = existingAccount && detectedCurrency && existingAccount.currency !== detectedCurrency

  return (
    <>
      <PageHeader
        title="Importar extrato"
        description="Envie o CSV exportado pelo seu banco. Nada sai do seu computador: os dados ficam salvos no navegador."
      />

      <div className="grid gap-6">
        <Card title="1. Conta e arquivo">
          <div className="flex flex-wrap items-end gap-4">
            <Field label="Conta">
              <select
                className={inputClass}
                value={selectedAccount}
                onChange={(e) => setAccountId(e.target.value === 'new' ? 'new' : Number(e.target.value))}
              >
                {accounts?.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.currency})
                  </option>
                ))}
                <option value="new">+ Nova conta</option>
              </select>
            </Field>
            {selectedAccount === 'new' && (
              <>
                <Field label="Nome da nova conta">
                  <input
                    className={inputClass}
                    placeholder="Ex.: Revolut, Nubank"
                    value={newAccountName}
                    onChange={(e) => setNewAccountName(e.target.value)}
                  />
                </Field>
                <Field label="Moeda">
                  <select
                    className={inputClass}
                    value={newAccountCurrency}
                    onChange={(e) => setNewAccountCurrency(e.target.value as Currency)}
                  >
                    {CURRENCIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </Field>
              </>
            )}
            <Field label="Arquivo CSV">
              <input
                type="file"
                accept=".csv,text/csv,.txt"
                className="text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-stone-200 file:px-3 file:py-2"
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  if (file) void handleFile(file)
                  e.target.value = ''
                }}
              />
            </Field>
          </div>
          {currencyMismatch && (
            <p className="mt-4 text-sm text-amber-800">
              ⚠ O arquivo parece estar em {detectedCurrency}, mas a conta “{existingAccount.name}” é em {existingAccount.currency}.
            </p>
          )}
          {error && <p className="mt-4 text-sm text-red-700">{error}</p>}
          {result && (
            <p className="mt-4 rounded-lg bg-stone-100 p-3 text-sm">
              <strong>{result.imported}</strong> transações importadas
              {result.duplicates > 0 && <>, {result.duplicates} já existiam e foram ignoradas</>}.{' '}
              <Link to="/transacoes" className="underline">
                Ver transações
              </Link>
            </p>
          )}
        </Card>

        {mapping && normalized && (
          <>
            <Card title={`2. Colunas — ${fileName}`}>
              <MappingEditor rows={rows} mapping={mapping} onChange={setMapping} onHeaderRowChange={changeHeaderRow} />
            </Card>

            <Card title="3. Conferir e importar">
              <p className="mb-4 text-sm text-stone-600">
                {normalized.valid.length} válidas
                {normalized.invalid.length > 0 && ` · ${normalized.invalid.length} com erro (serão puladas)`}
                {normalized.ignored > 0 && ` · ${normalized.ignored} linhas de saldo ignoradas`}
              </p>
              <PreviewTable normalized={normalized} currency={previewCurrency} />
              <div className="mt-4 flex gap-3">
                <button className={buttonClass} disabled={busy || !normalized.valid.length} onClick={handleImport}>
                  {busy ? 'Importando…' : `Importar ${normalized.valid.length} transações`}
                </button>
                <button className={secondaryButtonClass} onClick={() => setMapping(null)}>
                  Cancelar
                </button>
              </div>
            </Card>
          </>
        )}

        <Card title="Histórico de importações">
          {!history?.length ? (
            <EmptyState>Nenhuma importação ainda.</EmptyState>
          ) : (
            <table className="w-full text-sm">
              <thead className="text-left text-stone-500">
                <tr>
                  <th className="py-2 font-normal">Data</th>
                  <th className="font-normal">Conta</th>
                  <th className="font-normal">Arquivo</th>
                  <th className="text-right font-normal">Novas</th>
                  <th className="text-right font-normal">Duplicadas</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {history.map((h) => (
                  <tr key={h.id} className="border-t border-stone-100">
                    <td className="py-2">{new Date(h.importedAt).toLocaleString('pt-BR')}</td>
                    <td>{accountName(h.accountId)}</td>
                    <td className="max-w-48 truncate">{h.fileName}</td>
                    <td className="text-right tabular-nums">{h.imported}</td>
                    <td className="text-right tabular-nums">{h.duplicates}</td>
                    <td className="text-right">
                      <button
                        className="text-stone-500 underline hover:text-red-700"
                        onClick={() => {
                          if (confirm(`Remover as ${h.imported} transações desta importação?`)) void undoImport(h.id)
                        }}
                      >
                        Desfazer
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>

        <BackupCard />
      </div>
    </>
  )
}

function PreviewTable({ normalized, currency }: { normalized: ReturnType<typeof normalizeRows>; currency: Currency }) {
  const PREVIEW = 15
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-left text-stone-500">
          <tr>
            <th className="py-2 font-normal">#</th>
            <th className="font-normal">Data</th>
            <th className="font-normal">Descrição</th>
            <th className="text-right font-normal">Valor</th>
          </tr>
        </thead>
        <tbody>
          {normalized.valid.slice(0, PREVIEW).map((r) => (
            <tr key={r.line} className="border-t border-stone-100">
              <td className="py-1.5 text-stone-400">{r.line}</td>
              <td>{formatDate(r.date)}</td>
              <td className="max-w-md truncate">{r.description}</td>
              <td className={`text-right tabular-nums ${r.amount < 0 ? 'text-stone-900' : 'text-emerald-700'}`}>
                {formatMoney(r.amount, currency)}
              </td>
            </tr>
          ))}
          {normalized.invalid.slice(0, 5).map((r) => (
            <tr key={`e${r.line}`} className="border-t border-stone-100 bg-red-50 text-red-800">
              <td className="py-1.5">{r.line}</td>
              <td colSpan={2} className="max-w-md truncate">
                {r.raw.join(' · ')}
              </td>
              <td className="text-right">{r.reason}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {normalized.valid.length > PREVIEW && (
        <p className="mt-2 text-xs text-stone-500">Mostrando {PREVIEW} de {normalized.valid.length}.</p>
      )}
    </div>
  )
}
