/** Valores monetários são sempre armazenados em centavos (inteiro, com sinal). */
export type Cents = number

/** Data no formato ISO `YYYY-MM-DD`. */
export type ISODate = string

export const CURRENCIES = ['BRL', 'EUR', 'USD', 'GBP'] as const
export type Currency = (typeof CURRENCIES)[number]

export interface Account {
  id: number
  name: string
  currency: Currency
  createdAt: string
  /**
   * Saldo conhecido no fim de um dia. Com ele e as transações, o saldo de qualquer
   * outro dia é reconstruído (para frente e para trás).
   */
  balanceAnchor?: BalanceAnchor
}

export interface BalanceAnchor {
  date: ISODate
  /** Saldo ao fim do dia `date`. */
  balance: Cents
}

export type CategoryKind = 'income' | 'expense' | 'transfer'

export interface Category {
  id: number
  name: string
  kind: CategoryKind
  color: string
  /**
   * Conta mensal paga na virada do mês (ex.: aluguel): pagamentos a partir do dia
   * `LATE_PAYMENT_DAY` contam para o mês seguinte nas análises por categoria.
   */
  monthlyBill?: boolean
  /**
   * Categoria essencial (comida, saúde, transporte…): no plano de gastos diário ela é a última a
   * ser cortada — nunca recebe menos que ESSENTIAL_FLOOR do que costuma gastar.
   */
  essential?: boolean
  /** Dias da semana (0 = domingo) em que o gasto desta categoria acontece, no plano diário. Vazio/ausente = aprendido dos dados. */
  weekdays?: number[]
  /** Quantas vezes por mês (gastos ocasionais, ex.: saídas). Ausente = aprendido dos dados. */
  timesPerMonth?: number
  /**
   * Gasto fixo (ex.: transporte = passe mensal): o valor do mês é reservado de uma vez e a categoria
   * fica fora das colunas e do plano diário.
   */
  fixedInPlan?: boolean
}

export const LATE_PAYMENT_DAY = 20

/** Regra simples: se a descrição contém `pattern`, atribui a categoria. */
export interface CategoryRule {
  id: number
  /** Texto que a descrição contém. Vazio nas regras por valor. */
  pattern: string
  categoryId: number
  /** Regra por valor: gasto de exatamente este valor (positivo, em centavos). Só vale se nenhuma regra por nome casar. */
  amount?: Cents
}

export interface Transaction {
  id: number
  accountId: number
  importId?: number
  date: ISODate
  description: string
  /** Positivo = entrada, negativo = saída. */
  amount: Cents
  categoryId?: number
  /** Chave de deduplicação (conta + data + valor + descrição + ocorrência). */
  hash: string
}

export interface ImportBatch {
  id: number
  accountId: number
  fileName: string
  importedAt: string
  imported: number
  duplicates: number
}

/** Mapeamento de colunas salvo por "assinatura" de cabeçalho, para reaproveitar entre importações do mesmo banco. */
export interface ImportProfile {
  id: number
  signature: string
  mapping: import('../lib/csv/mapping').ColumnMapping
  updatedAt: string
}

export type PlanType = 'purchase' | 'investment'

export interface Plan {
  id: number
  name: string
  type: PlanType
  currency: Currency
  targetAmount: Cents
  targetDate: ISODate
  initialAmount: Cents
  monthlyContribution: Cents
  /** Taxa anual em decimal (0.1 = 10% a.a.). */
  annualRate: number
  createdAt: string
}
