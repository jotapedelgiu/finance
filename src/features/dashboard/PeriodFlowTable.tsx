import type { ReactNode } from 'react'
import type { Currency } from '../../db/types'
import { formatMoney } from '../../lib/format'
import type { PeriodFlow } from '../../lib/periods'

interface Props {
  periods: PeriodFlow[]
  currency: Currency
  periodHeader: string
  /** Rótulo da linha (pode ter uma segunda linha, ex.: "em andamento"). */
  label: (p: PeriodFlow) => ReactNode
}

/** Período a período, no formato de extrato: começou com + entrou − saiu = terminou com. */
export function PeriodFlowTable({ periods, currency, periodHeader, label }: Props) {
  const money = (c: number) => formatMoney(c, currency)
  return (
    <table className="w-full text-sm">
      <thead className="text-left text-stone-500">
        <tr>
          <th className="py-2 font-normal">{periodHeader}</th>
          <th className="text-right font-normal">Começou com</th>
          <th className="text-right font-normal">+ Entrou</th>
          <th className="text-right font-normal">− Saiu</th>
          <th className="text-right font-normal">= Terminou com</th>
          <th className="pl-6 font-normal">O que aconteceu</th>
        </tr>
      </thead>
      <tbody>
        {periods.map((p) => {
          const diff = p.income - p.expense
          return (
            <tr key={p.key} className="border-t border-stone-100">
              <td className="py-2.5 font-medium whitespace-nowrap">{label(p)}</td>
              <td className="text-right tabular-nums text-stone-500">{money(p.start)}</td>
              <td className="text-right tabular-nums">{money(p.income)}</td>
              <td className="text-right tabular-nums">{money(p.expense)}</td>
              <td className="text-right font-medium tabular-nums">{money(p.end)}</td>
              <td className="pl-6 text-stone-600">
                {diff < 0 ? (
                  <>
                    <span className="text-amber-800">▼</span> Gastou {money(-diff)} a mais do que entrou, usando o saldo que já tinha
                  </>
                ) : diff > 0 ? (
                  <>
                    <span className="text-emerald-700">▲</span> Sobrou {money(diff)}
                  </>
                ) : (
                  'Empatou'
                )}
              </td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}
