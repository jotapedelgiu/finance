import type { CategoryRule, Cents } from '../db/types'
import { matchText } from './text'

/** Casa no início de uma palavra; padrões curtos (≤ 4 letras) só como palavra inteira. */
export function ruleMatches(text: string, pattern: string): boolean {
  if (!pattern) return false
  const padded = ` ${text} `
  return pattern.length <= 4 ? padded.includes(` ${pattern} `) : padded.includes(` ${pattern}`)
}

/** A regra mais específica (padrão mais longo) que casa com a descrição. */
export function bestRule(description: string, rules: CategoryRule[]): CategoryRule | undefined {
  const text = matchText(description)
  let best: CategoryRule | undefined
  let bestLength = 0
  for (const rule of rules) {
    const pattern = matchText(rule.pattern)
    if (pattern.length > bestLength && ruleMatches(text, pattern)) {
      best = rule
      bestLength = pattern.length
    }
  }
  return best
}

/**
 * Categoria de uma transação: a regra por nome mais específica; se nenhuma casar, a regra por valor
 * (gasto de exatamente aquele valor, ex.: 16,25 € → Tabac). `amount` é o valor da transação, com sinal.
 */
export function matchCategory(description: string, rules: CategoryRule[], amount?: Cents): number | undefined {
  const byName = bestRule(
    description,
    rules.filter((r) => r.amount === undefined),
  )
  if (byName) return byName.categoryId
  if (amount === undefined || amount >= 0) return undefined
  return rules.find((r) => r.amount !== undefined && r.amount === -amount)?.categoryId
}
