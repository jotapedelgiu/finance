import type { Cents, ISODate } from '../db/types'

/** Taxa mensal equivalente a uma taxa anual composta. */
export function monthlyRate(annualRate: number): number {
  return Math.pow(1 + annualRate, 1 / 12) - 1
}

/** Valor futuro após `months` meses, com aporte no fim de cada mês. */
export function futureValue(initial: Cents, monthly: Cents, annualRate: number, months: number): Cents {
  const r = monthlyRate(annualRate)
  if (r === 0) return Math.round(initial + monthly * months)
  const growth = Math.pow(1 + r, months)
  return Math.round(initial * growth + (monthly * (growth - 1)) / r)
}

/** Aporte mensal necessário para atingir `target` em `months` meses. */
export function requiredMonthly(target: Cents, initial: Cents, annualRate: number, months: number): Cents {
  if (months <= 0) return Math.max(0, target - initial)
  const r = monthlyRate(annualRate)
  if (r === 0) return Math.max(0, Math.ceil((target - initial) / months))
  const growth = Math.pow(1 + r, months)
  return Math.max(0, Math.ceil(((target - initial * growth) * r) / (growth - 1)))
}

/** Meses até atingir a meta, ou `null` se não atingir em 100 anos. */
export function monthsToTarget(target: Cents, initial: Cents, monthly: Cents, annualRate: number): number | null {
  const r = monthlyRate(annualRate)
  let balance = initial
  for (let n = 0; n <= 1200; n++) {
    if (balance >= target) return n
    balance = balance * (1 + r) + monthly
  }
  return null
}

/** Meses inteiros entre duas datas ISO (mínimo 0). */
export function monthsBetween(from: ISODate, to: ISODate): number {
  const [fy, fm, fd] = from.split('-').map(Number)
  const [ty, tm, td] = to.split('-').map(Number)
  const months = (ty - fy) * 12 + (tm - fm) - (td < fd ? 1 : 0)
  return Math.max(0, months)
}

export interface ProjectionPoint {
  month: number
  balance: Cents
  contributed: Cents
}

export function projection(initial: Cents, monthly: Cents, annualRate: number, months: number): ProjectionPoint[] {
  const r = monthlyRate(annualRate)
  const points: ProjectionPoint[] = []
  let balance = initial
  for (let n = 0; n <= months; n++) {
    points.push({ month: n, balance: Math.round(balance), contributed: initial + monthly * n })
    balance = balance * (1 + r) + monthly
  }
  return points
}
