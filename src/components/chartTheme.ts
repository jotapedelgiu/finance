/** Cores dos gráficos como variáveis CSS, para acompanhar o tema claro/escuro. */
export const chartTheme = {
  grid: 'var(--color-stone-200)',
  axis: { stroke: 'var(--color-stone-500)', fontSize: 12, tickLine: false, axisLine: false },
  cursor: { fill: 'var(--color-stone-100)' },
  reference: 'var(--color-stone-600)',
  tooltip: {
    contentStyle: {
      background: 'var(--color-white)',
      border: '1px solid var(--color-stone-200)',
      borderRadius: 8,
      fontSize: 13,
    },
    labelStyle: { color: 'var(--color-stone-900)' },
  },
  legend: { fontSize: 12, color: 'var(--color-stone-600)' },
} as const
