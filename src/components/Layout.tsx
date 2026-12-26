import { useLiveQuery } from 'dexie-react-hooks'
import { NavLink, Outlet } from 'react-router-dom'
import { db } from '../db/db'
import { ThemeToggle } from './ThemeToggle'

const NAV = [
  { to: '/', label: 'Painel' },
  { to: '/importar', label: 'Importar extrato' },
  { to: '/transacoes', label: 'Transações' },
  { to: '/categorizar', label: 'Categorizar' },
  { to: '/categorias', label: 'Categorias e regras' },
  { to: '/planejamento', label: 'Planejamento' },
  { to: '/posicao-social', label: 'Posição social' },
]

export function Layout() {
  const uncategorized = useLiveQuery(() => db.transactions.filter((t) => t.categoryId === undefined).count(), [])
  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <aside className="border-b border-stone-200 bg-white md:w-60 md:shrink-0 md:border-r md:border-b-0">
        <div className="flex items-center justify-between px-5 py-5 md:block">
          <div className="text-lg font-semibold">Finanças</div>
          <div className="md:hidden">
            <ThemeToggle />
          </div>
        </div>
        <nav className="flex gap-1 overflow-x-auto px-3 pb-3 md:flex-col md:pb-0">
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              className={({ isActive }) =>
                `whitespace-nowrap rounded-lg px-3 py-2 text-sm ${
                  isActive ? 'bg-stone-900 text-white' : 'text-stone-700 hover:bg-stone-100'
                }`
              }
            >
              {item.label}
              {item.to === '/categorizar' && !!uncategorized && (
                <span className="ml-2 rounded-full bg-stone-200 px-1.5 py-0.5 text-xs tabular-nums text-stone-700">{uncategorized}</span>
              )}
            </NavLink>
          ))}
        </nav>
        <div className="hidden px-3 pt-6 md:block">
          <ThemeToggle />
        </div>
      </aside>
      <main className="min-w-0 flex-1 px-4 py-6 md:px-8">
        <div className="mx-auto max-w-6xl">
          <Outlet />
        </div>
      </main>
    </div>
  )
}
