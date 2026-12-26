import type { CategoryKind } from './types'

// Cores na ordem fixa da paleta categórica (ver src/index.css).
export const DEFAULT_CATEGORIES: [string, CategoryKind, string][] = [
  ['Salário', 'income', '#2a78d6'],
  ['Outras receitas', 'income', '#1baf7a'],
  ['Moradia', 'expense', '#eb6834'],
  ['Alimentação', 'expense', '#eda100'],
  ['Transporte', 'expense', '#6250d6'],
  ['Saúde', 'expense', '#e87ba4'],
  ['Lazer', 'expense', '#008300'],
  ['Assinaturas', 'expense', '#e34948'],
  // Despesas e receitas nunca aparecem no mesmo gráfico, então Compras reaproveita o azul de Salário.
  ['Compras', 'expense', '#2a78d6'],
  ['Outras despesas', 'expense', '#8a8984'],
  ['Investimentos', 'transfer', '#52514e'],
  ['Transferências', 'transfer', '#b5b4ad'],
]

/**
 * Dicionário inicial de estabelecimentos. Casa no início de uma palavra da descrição
 * (sem acentos/pontuação), então "boulange" pega "La P'tite Boulange" e "Boulangerie".
 * Padrões de até 4 letras precisam casar a palavra inteira ("gol" não pega "golf").
 * Evite nomes próprios comuns (ex.: "claude", "paul"): transferências trazem nomes de pessoas.
 * Regras criadas pelo usuário sempre se somam a estas; a mais específica (mais longa) vence.
 */
export const DEFAULT_RULES: Record<string, string[]> = {
  'Salário': ['salario', 'salaire', 'payroll'],
  'Moradia': ['aluguel', 'condominio', 'loyer', 'edf', 'engie', 'enel', 'sabesp', 'comgas', 'leroy merlin', 'ikea', 'castorama'],
  'Alimentação': [
    // mercados
    'supermercado', 'pao de acucar', 'assai', 'atacadao', 'carrefour', 'franprix', 'monoprix', 'lidl', 'aldi',
    'auchan', 'leclerc', 'intermarche', 'picard', 'g20', 'naturalia', 'biocoop', 'grand frais', 'super u',
    'hmarket', 'coop',
    // restaurantes, padarias, delivery
    'ifood', 'rappi', 'uber eats', 'deliveroo', 'just eat', 'mcdonald', 'burger king', 'kfc', 'subway', 'starbucks',
    'domino', 'pizza', 'boulange', 'padaria', 'restaurante', 'restaurant', 'brasserie', 'bistro', 'cafe', 'sushi',
    'kebab', 'pret a manger', 'five guys', 'pokawa', 'big mamma',
  ],
  'Transporte': [
    'uber', 'bolt', '99app', 'cabify', 'posto', 'shell', 'ipiranga', 'total energies', 'esso', 'navigo', 'ratp', 'sncf',
    'ouigo', 'trainline', 'blablacar', 'lime', 'dott', 'tier', 'velib', 'comutitres', 'autolib', 'easypark',
    'ryanair', 'easyjet', 'air france', 'latam', 'gol', 'azul',
  ],
  'Saúde': ['farmacia', 'drogasil', 'drogaria', 'droga raia', 'pharmacie', 'pharma', 'doctolib', 'medecin', 'dentiste', 'hospital', 'laboratorio', 'unimed', 'mutuelle'],
  'Lazer': ['shotgun', 'cinema', 'ugc', 'pathe', 'mk2', 'ingresso', 'steam', 'playstation', 'xbox', 'nintendo', 'epic games', 'riot games', 'blizzard', 'battle net', 'ubisoft', 'electronic arts', 'gog com', 'humble', 'roblox', 'twitch', 'ticketmaster', 'sympla', 'airbnb', 'booking', 'basic fit', 'smartfit', 'gympass'],
  'Assinaturas': [
    'netflix', 'spotify', 'disney', 'prime video', 'amazon prime', 'apple', 'icloud', 'google', 'youtube', 'deezer',
    'hbo', 'max com', 'canal', 'chatgpt', 'openai', 'anthropic', 'free mobile', 'free', 'sfr', 'bouygues', 'orange',
    'vivo', 'claro', 'revolut premium', 'revolut plus', 'revolut metal',
  ],
  'Compras': [
    // roupas e calçados
    'uniqlo', 'zara', 'h m', 'primark', 'shein', 'mango', 'pull and bear', 'bershka', 'stradivarius', 'massimo dutti',
    'cos', 'celio', 'jules', 'kiabi', 'zalando', 'asos', 'vinted', 'nike', 'adidas', 'new balance', 'foot locker',
    'courir', 'renner', 'riachuelo', 'c a', 'hering', 'centauro', 'netshoes', 'decathlon',
    // eletrônicos, livros, casa
    'fnac', 'darty', 'ldlc', 'back market', 'apple store', 'samsung', 'xiaomi', 'cultura', 'kabum', 'flying tiger',
    'muji', 'hema', 'gifi', 'magalu', 'magazine luiza', 'casas bahia', 'americanas', 'fast shop',
    // marketplaces e lojas de departamento
    'amazon', 'mercado livre', 'shopee', 'aliexpress', 'temu', 'ebay', 'etsy', 'cdiscount', 'leboncoin',
    'galeries lafayette', 'printemps', 'bhv',
    // beleza
    'sephora', 'nocibe', 'o boticario', 'natura',
  ],
  'Outras despesas': ['tabac'],
  'Investimentos': ['aplicacao', 'resgate', 'epargne', 'poupanca', 'tesouro', 'cdb', 'corretora', 'trade republic', 'boursorama'],
}

/**
 * Regras que saíram de outra categoria para "Compras" (v6). No upgrade, só são movidas
 * se ainda apontam para a categoria antiga — se o usuário mudou, a escolha dele vale.
 */
export const MOVED_TO_COMPRAS: Record<string, string> = {
  amazon: 'Outras despesas',
  'mercado livre': 'Outras despesas',
  shopee: 'Outras despesas',
  aliexpress: 'Outras despesas',
  shein: 'Outras despesas',
  zara: 'Outras despesas',
  'h m': 'Outras despesas',
  uniqlo: 'Outras despesas',
  primark: 'Outras despesas',
  fnac: 'Lazer',
  decathlon: 'Lazer',
}

export const defaultRuleList = (): [pattern: string, category: string][] =>
  Object.entries(DEFAULT_RULES).flatMap(([category, patterns]) => patterns.map((p) => [p, category] as [string, string]))
