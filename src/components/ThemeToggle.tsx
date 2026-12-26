import { useState } from 'react'

export function ThemeToggle() {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'))

  function toggle() {
    const next = !dark
    document.documentElement.classList.toggle('dark', next)
    try {
      localStorage.setItem('theme', next ? 'dark' : 'light')
    } catch {
      // armazenamento indisponível: o tema vale só para esta sessão
    }
    setDark(next)
  }

  return (
    <button
      onClick={toggle}
      className="rounded-lg px-3 py-2 text-left text-sm text-stone-500 hover:bg-stone-100"
      aria-label={dark ? 'Ativar modo claro' : 'Ativar modo escuro'}
    >
      {dark ? '☀ Modo claro' : '☾ Modo escuro'}
    </button>
  )
}
