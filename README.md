# Finanças

Gestão financeira pessoal: importe o extrato bancário em CSV, categorize as transações, acompanhe gráficos e crie planejamentos de compras e investimentos.

Tudo roda no navegador — os dados ficam no IndexedDB local (via Dexie), sem servidor.

## Stack

- Vite + React + TypeScript
- Dexie.js (IndexedDB) para persistência
- Papa Parse para leitura de CSV
- Recharts para gráficos
- Tailwind CSS v4
- Vitest para testes

## Comandos

```bash
npm install
npm run dev      # servidor de desenvolvimento
npm test         # testes (vitest)
npm run build    # type-check + build de produção
npm run lint     # oxlint
```

Para testar a importação, use [exemplos/extrato-exemplo.csv](exemplos/extrato-exemplo.csv).

Extratos reais colocados na raiz do projeto ficam fora do git (`*.csv` no `.gitignore`) e são verificados automaticamente por `src/lib/csv/local-files.test.ts`: o teste falha se alguma linha não for reconhecida.

Formatos testados: extrato genérico brasileiro (débito/crédito separados) e extrato consolidado do Revolut em francês (EUR, várias seções, datas como `1 janv. 2026`).

## Estrutura

```
src/
  db/                 tipos do domínio e schema Dexie (com categorias/regras iniciais)
  lib/
    csv/parse.ts      leitura do arquivo (UTF-8 / Windows-1252), parse, detecção do cabeçalho
    csv/mapping.ts    mapeamento de colunas, parse de datas e valores no formato brasileiro
    importer.ts       importação com deduplicação, desfazer importação, aplicar regras
    categorize.ts     categorização por regras ("descrição contém…")
    analytics.ts      agregações mensais e por categoria
    plans.ts          matemática dos planejamentos (juros compostos, aporte necessário)
  features/
    import/           upload do CSV, mapeamento de colunas, prévia, histórico
    transactions/     lista com filtros e edição de categoria
    categories/       categorias e regras
    dashboard/        indicadores e gráficos
    plans/            metas de compra/investimento com projeção
```

## Decisões

- **Valores em centavos (inteiros)** para evitar erros de ponto flutuante. Positivo = entrada, negativo = saída.
- **Deduplicação**: cada transação tem um `hash` (conta + data + valor + descrição + nº da ocorrência no arquivo). Reimportar o mesmo extrato, ou um com período sobreposto, não duplica lançamentos.
- **Mapeamento salvo por layout**: ao importar, o mapeamento de colunas é guardado pela assinatura do cabeçalho e reaplicado no próximo extrato do mesmo banco.
- **Moeda por conta**: detectada no arquivo (€, R$, "(EUR)"…). Painel e planejamentos analisam uma moeda por vez — valores de moedas diferentes nunca são somados.
- **Transferências** (categoria do tipo "transferência", ex.: aplicações) não entram em receitas/despesas.
- Linhas de saldo (`SALDO ANTERIOR`, `TOTAL`…) são ignoradas na importação.
