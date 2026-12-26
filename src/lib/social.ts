/**
 * Limites de renda do Observatoire des inégalités — "L'échelle des revenus"
 * (https://www.inegalites.fr/echelle-des-revenus, página de 22/09/2026).
 * Euros por mês, pessoa sozinha, depois de impostos e benefícios sociais.
 * A linha de pobreza a 50% da mediana é dado do Insee de 2024; a página não informa o ano de dados
 * de cada limite de classe.
 */
export const THRESHOLDS = {
  pauvrete: 1114,
  populaires: 1748,
  mediana: 2228,
  aisees: 3232,
  riches: 4456,
} as const

/** Maior valor mostrado na escala. */
export const SCALE_MAX = 5500

export const SOURCE_URL = 'https://www.inegalites.fr/echelle-des-revenus'

export type ClassKey = 'populaires' | 'moyennes_inferieures' | 'moyennes' | 'aisees' | 'riches'

export interface ClassInfo {
  key: ClassKey
  /** Nome em francês. */
  fr: string
  hint: string
}

/** Classe do Observatoire para um nível de vida mensal (renda do domicílio ÷ UC), em euros. */
export function classify(niveauDeVie: number): ClassInfo {
  const t = THRESHOLDS
  if (niveauDeVie >= t.riches) return { key: 'riches', fr: 'Riches', hint: 'acima do seuil de richesse, o dobro da mediana.' }
  if (niveauDeVie >= t.aisees) return { key: 'aisees', fr: 'Catégories aisées', hint: 'entre os 20% de renda mais alta.' }
  if (niveauDeVie >= t.mediana) return { key: 'moyennes', fr: 'Classes moyennes', hint: 'a classe média, na metade de cima (acima da mediana).' }
  if (niveauDeVie >= t.populaires) {
    return {
      key: 'moyennes_inferieures',
      fr: 'Classes moyennes inférieures',
      hint: 'a parte de baixo da classe média: acima do limite das classes populaires e abaixo da mediana.',
    }
  }
  return {
    key: 'populaires',
    fr: 'Classes populaires',
    hint: niveauDeVie >= t.pauvrete ? 'entre os 30% mais modestos, acima da linha de pobreza.' : 'entre os 30% mais modestos, abaixo da linha de pobreza.',
  }
}

/** Fronteira de classe a menos de `margin` euros, se houver. */
export function nearestBorder(niveauDeVie: number, margin = 150): { limit: number; between: string; distance: number } | null {
  const borders = [
    { limit: THRESHOLDS.populaires, between: 'classes populaires e classes moyennes' },
    { limit: THRESHOLDS.aisees, between: 'classes moyennes e catégories aisées' },
  ]
  const hit = borders.find((b) => Math.abs(niveauDeVie - b.limit) <= margin)
  return hit ? { ...hit, distance: Math.abs(niveauDeVie - hit.limit) } : null
}
