import { useState } from 'react'
import { Card, secondaryButtonClass } from '../../components/ui'
import { createBackup, downloadText, parseBackup, restoreBackup, transactionsCsv } from '../../lib/backup'
import { todayISO } from '../../lib/format'

/** Backup e restauração dos dados, que ficam só neste navegador. */
export function BackupCard() {
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  async function run(action: () => Promise<string>) {
    setMessage('')
    setError('')
    try {
      setMessage(await action())
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Algo deu errado.')
    }
  }

  const exportBackup = () =>
    run(async () => {
      const backup = await createBackup()
      downloadText(`financas-backup-${todayISO()}.json`, JSON.stringify(backup), 'application/json')
      return `Backup baixado: ${backup.tables.transactions.length} transações, ${backup.tables.categories.length} categorias e ${backup.tables.rules.length} regras.`
    })

  const exportCsv = () =>
    run(async () => {
      const csv = await transactionsCsv()
      downloadText(`transacoes-categorizadas-${todayISO()}.csv`, csv, 'text/csv', true)
      return 'CSV de transações categorizadas baixado.'
    })

  const restore = (file: File) =>
    run(async () => {
      const backup = parseBackup(await file.text())
      const { transactions } = backup.tables
      if (!confirm(`Restaurar este backup vai SUBSTITUIR todos os dados atuais por ${transactions.length} transações do arquivo. Continuar?`)) {
        return 'Restauração cancelada.'
      }
      const summary = await restoreBackup(backup)
      // Recarrega para aplicar também as preferências (orçamento, tema…).
      setTimeout(() => window.location.reload(), 800)
      return `Backup restaurado: ${summary.transactions} transações, ${summary.categories} categorias e ${summary.rules} regras. Recarregando…`
    })

  return (
    <Card title="Backup dos seus dados">
      <p className="mb-4 text-sm text-stone-500">
        Seus dados ficam apenas neste navegador: se você limpar os dados do site ou trocar de computador, eles somem. Baixe um backup
        de tempos em tempos.
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <button className={secondaryButtonClass} onClick={exportBackup}>
          Baixar backup (.json)
        </button>
        <button className={secondaryButtonClass} onClick={exportCsv}>
          Baixar transações categorizadas (.csv)
        </button>
        <label className={`${secondaryButtonClass} cursor-pointer`}>
          Restaurar backup…
          <input
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0]
              if (file) void restore(file)
              e.target.value = ''
            }}
          />
        </label>
      </div>
      {message && <p className="mt-4 text-sm text-emerald-700">{message}</p>}
      {error && <p className="mt-4 text-sm text-red-700">{error}</p>}
    </Card>
  )
}
