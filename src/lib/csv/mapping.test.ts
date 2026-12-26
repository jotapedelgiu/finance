import { describe, expect, it } from 'vitest'
import { buildHashes } from '../importer'
import { detectCurrency, detectHeaderRow, parseCsv } from './parse'
import { guessMapping, normalizeRows, parseAmount, parseDate } from './mapping'

describe('parseAmount', () => {
  it.each([
    ['1.234,56', ',', 123456],
    ['-1.234,56', ',', -123456],
    ['R$ -50,00', ',', -5000],
    ['(10,00)', ',', -1000],
    ['50,00 D', ',', -5000],
    ['50,00 C', ',', 5000],
    ['25,90-', ',', -2590],
    ['1,234.56', '.', 123456],
    ['-0.1', '.', -10],
    ['', ',', null],
    ['abc', ',', null],
  ] as const)('%s (%s) → %s', (input, dec, expected) => {
    expect(parseAmount(input, dec)).toBe(expected)
  })
})

describe('parseDate', () => {
  it('lê formatos comuns', () => {
    expect(parseDate('05/03/2026', 'DD/MM/YYYY')).toBe('2026-03-05')
    expect(parseDate('5/3/26', 'DD/MM/YYYY')).toBe('2026-03-05')
    expect(parseDate('2026-03-05', 'YYYY-MM-DD')).toBe('2026-03-05')
    expect(parseDate('03/05/2026 10:00', 'MM/DD/YYYY')).toBe('2026-03-05')
  })
  it('lê meses por extenso em pt/fr/en', () => {
    const f = 'D MMM YYYY' as const
    expect(parseDate('1 janv. 2026', f)).toBe('2026-01-01')
    expect(parseDate('1er juillet 2026', f)).toBe('2026-07-01')
    expect(parseDate('5 de março de 2026', f)).toBe('2026-03-05')
    expect(parseDate('20 sept. 2026', f)).toBe('2026-09-20')
    expect(parseDate('31 dez 2025', f)).toBe('2025-12-31')
    expect(parseDate('05-Mar-26', f)).toBe('2026-03-05')
    expect(parseDate('30 févr. 2026', f)).toBeNull()
    // inglês, mês primeiro (Revolut em inglês)
    expect(parseDate('Sep 1, 2025', f)).toBe('2025-09-01')
    expect(parseDate('September 21st, 2026', f)).toBe('2026-09-21')
    expect(parseDate('May 3, 2026', f)).toBe('2026-05-03')
    expect(parseDate('Dec 31, 2025', f)).toBe('2025-12-31')
  })
  it('rejeita datas impossíveis', () => {
    expect(parseDate('31/02/2026', 'DD/MM/YYYY')).toBeNull()
    expect(parseDate('Saldo', 'DD/MM/YYYY')).toBeNull()
  })
})

describe('extrato completo', () => {
  const csv = [
    'Banco Exemplo;;;',
    'Agência 0001 Conta 12345-6;;;',
    'Data;Lançamento;Débito;Crédito',
    '01/03/2026;SALDO ANTERIOR;;1.000,00',
    '02/03/2026;PIX RECEBIDO SALARIO;;5.000,00',
    '03/03/2026;IFOOD *RESTAURANTE;45,90;',
    '03/03/2026;IFOOD *RESTAURANTE;45,90;',
    'xx/03/2026;LINHA QUEBRADA;1,00;',
  ].join('\n')

  it('detecta cabeçalho, mapeia colunas e normaliza', () => {
    const rows = parseCsv(csv)
    const headerRow = detectHeaderRow(rows)
    expect(headerRow).toBe(2)

    const mapping = guessMapping(rows, headerRow)
    expect(mapping).toMatchObject({ date: 0, description: 1, amountMode: 'split', debit: 2, credit: 3 })

    const result = normalizeRows(rows, mapping)
    expect(result.ignored).toBe(1)
    expect(result.invalid).toHaveLength(1)
    expect(result.valid.map((r) => r.amount)).toEqual([500000, -4590, -4590])

    // Lançamentos idênticos recebem hashes distintos.
    const hashes = buildHashes(1, result.valid)
    expect(new Set(hashes).size).toBe(3)
  })

  it('lê extrato consolidado do Revolut (fr-FR, várias seções, EUR)', () => {
    const revolut = [
      '"Comptes courants Récapitulatifs",,,,,,,',
      ',,,,,,,',
      '"Compte personnel (EUR)",,,,,,,',
      '"Numéro de compte (IBAN)","FR00XXXX","Date d\'ouverture","10 mars 2024",,,,',
      ',,"Solde d\'ouverture","1 627,04€",,,,',
      '---------,,,,,,,',
      '"Comptes courants Relevés de transactions",,,,,,,',
      'Date,Description,Catégorie,"Argent entrant/sortant",Solde,"Impôt retenu","Autres taxes",Frais',
      '"1 janv. 2026",Franprix,Commerçant,"-23,80€","1 567,95€","0,00€","0,00€","0,00€"',
      '"3 févr. 2026","Café d&#39;Angle",Commerçant,"-2,90€","1 565,05€","0,00€","0,00€","0,00€"',
      '"14 août 2026","Top-up",Rechargez,"1 200,00€","2 765,05€","0,00€","0,00€","0,00€"',
      '"1 déc. 2026",Shotgun,Remboursement,"26,09€","2 791,14€","0,00€","0,00€","0,00€"',
      'Total,,,"1 199,39€",,"0,00€","0,00€","0,00€"',
      ',,,,,,,',
      '---------,,,,,,,',
      'Date,Description,"Gross rate","Gross interest","Impôts retenus","Other taxes",Fees,"Net interest"',
      '17/06/2026,"Intérêts nets",2.187%,"0,01€","0,00€","0,00€","0,00€","0,01€"',
    ].join('\n')

    const rows = parseCsv(revolut)
    expect(detectCurrency(rows)).toBe('EUR')
    const mapping = guessMapping(rows, detectHeaderRow(rows))
    expect(mapping).toMatchObject({ date: 0, description: 1, amountMode: 'single', amount: 3, dateFormat: 'D MMM YYYY' })

    const result = normalizeRows(rows, mapping)
    expect(result.invalid).toEqual([])
    expect(result.valid.map((r) => [r.date, r.description, r.amount])).toEqual([
      ['2026-01-01', 'Franprix', -2380],
      ['2026-02-03', "Café d'Angle", -290],
      ['2026-08-14', 'Top-up', 120000],
      ['2026-12-01', 'Shotgun', 2609],
    ])
  })

  it('não descarta compras cujo nome começa com "Total" ou "Saldo"', () => {
    const rows = parseCsv('Data;Descrição;Valor\n01/03/2026;TotalEnergies;-1,95\n02/03/2026;Saldoce Doceria;-8,00\n03/03/2026;SALDO DO DIA;100,00\n04/03/2026;Total;5,00')
    const result = normalizeRows(rows, guessMapping(rows, 0))
    expect(result.valid.map((r) => r.description)).toEqual(['TotalEnergies', 'Saldoce Doceria'])
    expect(result.ignored).toBe(2)
  })

  it('mapeia extrato com coluna única de valor', () => {
    const rows = parseCsv('Data,Descrição,Valor\n2026-03-01,Uber,-23.50\n2026-03-02,Salário,4000.00')
    const mapping = guessMapping(rows, detectHeaderRow(rows))
    expect(mapping).toMatchObject({ amountMode: 'single', amount: 2, dateFormat: 'YYYY-MM-DD', decimalSeparator: '.' })
    expect(normalizeRows(rows, mapping).valid.map((r) => r.amount)).toEqual([-2350, 400000])
  })
})
