import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { Layout } from './components/Layout'
import { CategoriesPage } from './features/categories/CategoriesPage'
import { CategorizePage } from './features/categorize/CategorizePage'
import { DashboardPage } from './features/dashboard/DashboardPage'
import { ImportPage } from './features/import/ImportPage'
import { PlansPage } from './features/plans/PlansPage'
import { SocialPositionPage } from './features/social/SocialPositionPage'
import { TransactionsPage } from './features/transactions/TransactionsPage'

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<DashboardPage />} />
          <Route path="importar" element={<ImportPage />} />
          <Route path="transacoes" element={<TransactionsPage />} />
          <Route path="categorizar" element={<CategorizePage />} />
          <Route path="categorias" element={<CategoriesPage />} />
          <Route path="planejamento" element={<PlansPage />} />
          <Route path="posicao-social" element={<SocialPositionPage />} />
        </Route>
      </Routes>
    </BrowserRouter>
  )
}
