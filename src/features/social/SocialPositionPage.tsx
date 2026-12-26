import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Card, EmptyState, Field, PageHeader, inputClass } from '../../components/ui'
import { db } from '../../db/db'
import { inCurrency } from '../../lib/analytics'
import { formatMoney, formatMonth, todayISO } from '../../lib/format'
import { salaryCategoryIds, salarySeries } from '../../lib/salary'
import { SCALE_MAX, SOURCE_URL, THRESHOLDS, classify, nearestBorder } from '../../lib/social'

const eur = (v: number) => Math.round(v).toLocaleString('pt-BR')
const euros = (v: number) => `€ ${eur(v)}`
/** Os limites do Observatoire são mensais; a página mostra o equivalente anual (× 12). */
const yr = (monthly: number) => euros(monthly * 12)
const pct = (v: number) => Math.max(0, Math.min(100, (v / SCALE_MAX) * 100))

const BANDS = [
  { n: 1, fr: 'Classes populaires', share: '30%', from: 0, to: THRESHOLDS.populaires },
  { n: 2, fr: 'Classes moyennes', share: '50%', from: THRESHOLDS.populaires, to: THRESHOLDS.aisees },
  { n: 3, fr: 'Catégories aisées', share: '20%', from: THRESHOLDS.aisees, to: THRESHOLDS.riches },
  { n: 4, fr: 'Riches', share: 'a partir do dobro da mediana', from: THRESHOLDS.riches, to: SCALE_MAX },
]

function readUc(): string {
  try {
    return localStorage.getItem('householdUc') ?? '1'
  } catch {
    return '1'
  }
}

/** Onde a sua renda cai na escala de classes do Observatoire des inégalités. */
export function SocialPositionPage() {
  const transactions = useLiveQuery(() => db.transactions.toArray(), [])
  const categories = useLiveQuery(() => db.categories.toArray(), [])
  const accounts = useLiveQuery(() => db.accounts.toArray(), [])
  const [incomeText, setIncomeText] = useState<string | null>(null) // null = usar a renda calculada
  const [ucText, setUcText] = useState(readUc)

  // Renda anual = o acumulado de salário dos últimos 12 meses, o mesmo número do card "Salário: últimos 12 meses"
  // do Painel (só salário, do mesmo período).
  const measured = useMemo(() => {
    if (!transactions || !categories || !accounts) return null
    const eurTransactions = inCurrency(transactions, accounts, 'EUR')
    if (!eurTransactions.length) return { hasEuro: false as const }
    const summary = salarySeries(eurTransactions, salaryCategoryIds(categories), todayISO(), 12)
    return {
      hasEuro: true as const,
      months: summary.months.filter((m) => m.amount > 0).map((m) => ({ month: m.month, income: m.amount })),
      annual: summary.total / 100, // em euros por ano (19.404,48)
      monthsPaid: summary.monthsPaid,
      first: summary.months[0].month,
      last: summary.months[summary.months.length - 1].month,
    }
  }, [transactions, categories, accounts])

  if (!measured) return null
  if (!measured.hasEuro) {
    return (
      <>
        <PageHeader title="Posição social" />
        <EmptyState>
          Os limites do Observatoire des inégalités são em euros e não há nenhuma conta em EUR.{' '}
          <Link to="/importar" className="underline">
            Importe um extrato em euros
          </Link>{' '}
          para ver onde você está.
        </EmptyState>
      </>
    )
  }

  const uc = Math.max(1, Number(ucText.replace(',', '.')) || 1)
  const annual = incomeText === null ? measured.annual : Math.max(0, Number(incomeText.replace(',', '.')) || 0)
  const monthly = annual / 12 // os limites do Observatoire são mensais
  const nv = monthly / uc
  const cls = classify(nv)
  const near = nearestBorder(nv)
  const withinMiddle = ((nv - THRESHOLDS.populaires) / (THRESHOLDS.aisees - THRESHOLDS.populaires)) * 100
  const lowest = measured.months.length ? Math.min(...measured.months.map((m) => m.income)) / 100 : 0
  const highest = measured.months.length ? Math.max(...measured.months.map((m) => m.income)) / 100 : 0
  const below = measured.months.filter((m) => m.income / 100 / uc < THRESHOLDS.populaires)
  const period = measured.first ? `${formatMonth(measured.first)} a ${formatMonth(measured.last)}` : ''

  const distances = [
    ['Seuil de pauvreté (50% da mediana)', THRESHOLDS.pauvrete],
    ['Limite das classes populaires (30% mais modestos)', THRESHOLDS.populaires],
    ['Niveau de vie médian', THRESHOLDS.mediana],
    ['Entrada nas catégories aisées (20% mais altos)', THRESHOLDS.aisees],
    ['Seuil de richesse (2 × mediana)', THRESHOLDS.riches],
  ] as const

  return (
    <>
      <PageHeader
        title="Posição social"
        description="Seu niveau de vie comparado às classes do Observatoire des inégalités, na França."
      />

      <div className="grid gap-6">
        <Card>
          <div className="grid items-center gap-6 lg:grid-cols-[1.2fr_1fr]">
            <div>
              <span className="rounded-full border border-stone-200 px-2.5 py-0.5 text-xs text-stone-500">
                {uc === 1 ? 'pessoa sozinha' : 'domicílio'} · {String(uc).replace('.', ',')} UC
              </span>
              <p className="mt-2 text-3xl font-bold tracking-tight">{cls.fr}</p>
              <p className="mt-1 text-sm text-stone-600">{cls.hint}</p>
              {near && (
                <p className="mt-3 rounded-lg border border-series-2 px-3 py-2 text-sm">
                  Você está a {yr(near.distance)} por ano do limite entre {near.between}: uma pequena variação de renda muda a sua classificação.
                </p>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Stat value={yr(nv)} label={`seu nível de vida por ano (niveau de vie), cerca de ${euros(nv)} por mês`} />
              <Stat value={`${Math.round((100 * nv) / THRESHOLDS.mediana)}%`} label={`da mediana (${yr(THRESHOLDS.mediana)} por ano)`} />
              <Stat
                value={nv < THRESHOLDS.populaires ? 'abaixo' : nv >= THRESHOLDS.aisees ? 'acima' : `${Math.round(withinMiddle)}% da faixa`}
                label="posição na faixa das classes moyennes"
              />
              <Stat
                value={`${nv >= THRESHOLDS.pauvrete ? '' : '−'}${yr(Math.abs(nv - THRESHOLDS.pauvrete))}`}
                label={`${nv >= THRESHOLDS.pauvrete ? 'acima' : 'abaixo'} da linha de pobreza (${yr(THRESHOLDS.pauvrete)} por ano)`}
              />
            </div>
          </div>
        </Card>

        <Card title="A escala de renda (por ano, depois de impostos e benefícios)">
          <p className="mb-4 text-sm text-stone-600">
            A largura de cada faixa é o <strong>valor da renda</strong>, não o número de pessoas. Entre parênteses, a fatia da população em cada
            uma.
          </p>
          <div className="overflow-x-auto pb-1">
            <div className="relative mx-1.5 h-[250px] min-w-[700px]">
              {/* limites das faixas */}
              {[THRESHOLDS.populaires, THRESHOLDS.aisees, THRESHOLDS.riches].map((v) => (
                <span
                  key={v}
                  className="absolute top-0.5 -translate-x-1/2 text-xs font-semibold whitespace-nowrap tabular-nums"
                  style={{ left: `${pct(v)}%` }}
                >
                  {yr(v)}
                </span>
              ))}
              {/* faixas */}
              <div className="absolute top-7 right-0 left-0 flex h-[74px] overflow-hidden rounded-[10px] border border-stone-200">
                {BANDS.map((b) => (
                  <div
                    key={b.fr}
                    className="grid place-content-center border-r-2 border-white px-1.5 py-1 text-center text-[13px] leading-tight last:border-r-0"
                    style={{ width: `${pct(b.to) - pct(b.from)}%`, background: `var(--color-band-${b.n})`, color: `var(--color-band-${b.n}-ink)` }}
                  >
                    <b className="text-sm">{b.fr}</b>
                    <small className="opacity-85">({b.share})</small>
                  </div>
                ))}
              </div>
              {/* linhas de referência */}
              {[
                { v: THRESHOLDS.pauvrete, t: 'seuil de pauvreté' },
                { v: THRESHOLDS.mediana, t: 'niveau de vie médian' },
              ].map((r) => (
                <div key={r.t}>
                  <div className="absolute top-[102px] h-[30px] border-l-2 border-dashed border-stone-400" style={{ left: `${pct(r.v)}%` }} />
                  <div
                    className="absolute top-[136px] -translate-x-1/2 text-center text-xs leading-snug whitespace-nowrap text-stone-600"
                    style={{ left: `${pct(r.v)}%` }}
                  >
                    <b className="block text-stone-900 tabular-nums">{yr(r.v)}</b>
                    {r.t}
                  </div>
                </div>
              ))}
              {/* você */}
              <div className="absolute top-5 transition-[left]" style={{ left: `${pct(nv)}%` }}>
                <div className="absolute h-[218px] -translate-x-[1.5px] border-l-[3px] border-series-2" />
                <div className="absolute top-[55px] -left-2 size-4 rounded-full border-[3px] border-white bg-series-2" />
                <div className="absolute top-[190px] -translate-x-1/2 rounded-lg bg-series-2 px-2.5 py-1 text-[13px] font-bold whitespace-nowrap text-white">
                  Você · {yr(nv)}/ano
                  {nv > SCALE_MAX && ' (fora da escala)'}
                </div>
              </div>
            </div>
          </div>
          <p className="mt-1.5 text-xs text-stone-400">Escala cortada em {yr(SCALE_MAX)} por ano. Os limites são os valores mensais do Observatoire multiplicados por 12, para uma pessoa sozinha.</p>
        </Card>

        <Card title="Ajuste para a sua situação">
          <p className="text-sm text-stone-600">
            {incomeText === null
              ? `A renda é o acumulado de salário dos últimos 12 meses (${period}): ${formatMoney(Math.round(measured.annual * 100), 'EUR')}, o mesmo valor do card de salário do Painel. Foram ${measured.monthsPaid} salários, porque o do mês atual ainda não caiu.`
              : 'Você está usando uma renda digitada por você.'}{' '}
            Se mora com outras pessoas, informe a renda do domicílio e as unidades de consumo.
          </p>
          <div className="mt-3 flex flex-wrap items-end gap-x-6 gap-y-3">
            <Field label="Renda anual do ménage (€ por ano)">
              <input
                className={`${inputClass} w-40`}
                inputMode="decimal"
                value={incomeText ?? String(measured.annual)}
                onChange={(e) => setIncomeText(e.target.value)}
              />
            </Field>
            <Field label="Unidades de consumo (UC)">
              <input
                className={`${inputClass} w-40`}
                inputMode="decimal"
                value={ucText}
                onChange={(e) => {
                  setUcText(e.target.value)
                  try {
                    localStorage.setItem('householdUc', e.target.value)
                  } catch {
                    // vale só nesta sessão
                  }
                }}
              />
            </Field>
            {incomeText !== null && (
              <button className="pb-2 text-sm underline" onClick={() => setIncomeText(null)}>
                usar a renda dos extratos
              </button>
            )}
            <p className="text-xs text-stone-500">
              Nível de vida = renda do domicílio ÷ UC.
              <br />
              1º adulto = 1 · outro adulto ou jovem de 14+ = +0,5 · criança com menos de 14 anos = +0,3.
            </p>
          </div>
        </Card>

        <Card title="A que distância você está de cada marco" className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-stone-500">
              <tr>
                <th className="py-2 font-normal">Marco</th>
                <th className="text-right font-normal">Limite por ano (por mês)</th>
                <th className="text-right font-normal">Diferença para você</th>
              </tr>
            </thead>
            <tbody>
              {distances.map(([name, v]) => {
                const d = nv - v
                return (
                  <tr key={name} className="border-t border-stone-100">
                    <td className="py-2.5">{name}</td>
                    <td className="text-right tabular-nums">
                      {yr(v)} <span className="text-stone-500">({euros(v)}/mês)</span>
                    </td>
                    <td className={`text-right font-semibold tabular-nums ${d >= 0 ? 'text-series-1' : 'text-series-2'}`}>
                      {d >= 0 ? `você está ${yr(d)} acima` : `faltam ${yr(-d)}`}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </Card>

        <Card title="Como cada classe se chama em francês">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <ClassCard
              n={1}
              fr="Classes populaires"
              pt="os 30% mais modestos (também catégories populaires, ou classes modestes)"
              range={`até ${yr(THRESHOLDS.populaires)} por ano`}
            />
            <ClassCard
              n={2}
              fr="Classes moyennes"
              pt="a classe média, cerca de 50% da população"
              range={`${yr(THRESHOLDS.populaires)} a ${yr(THRESHOLDS.aisees)} por ano`}
              alt="a parte de baixo: classes moyennes inférieures"
            />
            <ClassCard
              n={3}
              fr="Catégories aisées"
              pt="as classes abastadas, os 20% de renda mais alta (classes aisées)"
              range={`a partir de ${yr(THRESHOLDS.aisees)} por ano`}
            />
            <ClassCard
              n={4}
              fr="Riches"
              pt="os ricos: acima do seuil de richesse, o dobro da mediana"
              range={`a partir de ${yr(THRESHOLDS.riches)} por ano`}
            />
          </div>
          <h3 className="mt-6 mb-1 text-sm font-medium text-stone-600">Outros termos que aparecem junto</h3>
          <ul className="grid gap-x-8 sm:grid-cols-2">
            {[
              ['Seuil de pauvreté', 'linha de pobreza'],
              ['Niveau de vie médian', 'nível de vida mediano'],
              ['Revenu disponible', 'renda disponível'],
              ['Unité de consommation (UC)', 'unidade de consumo'],
              ['Ménage', 'domicílio'],
            ].map(([fr, pt]) => (
              <li key={fr} className="flex justify-between gap-3 border-t border-stone-100 py-2 text-sm">
                <em>{fr}</em>
                <span className="text-stone-600">{pt}</span>
              </li>
            ))}
          </ul>
        </Card>

        <footer className="grid gap-1 text-xs text-stone-400">
          <span>
            <strong>Como foi calculado.</strong> Renda anual = acumulado de salário (já líquido de imposto) dos últimos 12 meses, sem o CAF, sem as transferências da família e sem descontar o
            aluguel.
            {measured.months.length > 0 && (
              <>
                {' '}
                {period}: {formatMoney(Math.round(measured.annual * 100), 'EUR')} por ano ({measured.monthsPaid} salários), ou {euros(measured.annual / 12)} por mês; mês a mês o salário variou entre {euros(lowest)} e {euros(highest)}
                {below.length > 0 &&
                  `; em ${below.map((m) => formatMonth(m.month)).join(', ')} ficou abaixo do limite das classes populaires`}
                .
              </>
            )}
          </span>
          <span>
            Limites (mensais × 12) da página <a className="underline" href={SOURCE_URL} target="_blank" rel="noreferrer">L’échelle des revenus</a>, do
            Observatoire des inégalités (22/09/2026): valores mensais para uma pessoa sozinha, depois de impostos e benefícios sociais. A linha de
            pobreza é dado do Insee de 2024; a página não informa o ano de dados de cada limite de classe.
          </span>
          <span>É uma estimativa para situar a renda, não um diagnóstico: o Observatoire usa a renda disponível de toda a família, com todas as fontes.</span>
        </footer>
      </div>
    </>
  )
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <div className="rounded-xl border border-stone-200 px-3 py-2.5">
      <b className="block text-lg tabular-nums">{value}</b>
      <span className="text-xs text-stone-500">{label}</span>
    </div>
  )
}

function ClassCard({ n, fr, pt, range, alt }: { n: number; fr: string; pt: string; range: string; alt?: string }) {
  return (
    <div className="grid content-start gap-1 rounded-[14px] p-3.5" style={{ background: `var(--color-band-${n})`, color: `var(--color-band-${n}-ink)` }}>
      <span className="text-[17px] font-bold">{fr}</span>
      <span className="text-[13px] opacity-90">{pt}</span>
      <span className="mt-1.5 text-[13px] font-semibold tabular-nums">{range}</span>
      {alt && <span className="text-xs opacity-85">{alt}</span>}
    </div>
  )
}
