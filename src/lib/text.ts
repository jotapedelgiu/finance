/** Minúsculas, sem acentos e com espaços colapsados — usado para comparar textos de extrato. */
export function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

/** Forma usada para casar regras: como `normalizeText`, mas pontuação vira espaço ("McDonald's" → "mcdonald s"). */
export function matchText(value: string): string {
  return normalizeText(value)
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

/**
 * Identifica o estabelecimento de uma descrição, para agrupar e aprender categorias:
 * "IFOOD *RESTAURANTE 123" → "ifood"; "Uber *Trip HELP.UBER.COM" → "uber"; "Le Lakanal" → "le lakanal".
 * Corta no "*" (o que vem depois costuma ser detalhe da compra) e descarta tokens com dígitos
 * (datas, códigos, números de pedido).
 */
export function merchantKey(description: string): string {
  const head = description.split('*')[0] || description
  const key = matchText(head)
    .split(' ')
    .filter((token) => token && !/\d/.test(token))
    .join(' ')
  return key || matchText(description)
}
