import { Navigate, Route, Routes } from 'react-router-dom'
import AppShell from './components/layout/AppShell'
import ClientDetail from './features/clients/ClientDetail'
import ClientForm from './features/clients/ClientForm'
import { ClientsProvider } from './features/clients/ClientsContext'
import ClientsLayout, { ClientsIndexPane } from './features/clients/ClientsLayout'
import DailyNotifier from './features/home/DailyNotifier'
import HomePage from './pages/HomePage'
import CardImportPage from './pages/CardImportPage'
import LedgerPage from './pages/LedgerPage'
import MailPage from './pages/MailPage'
import MorePage from './pages/MorePage'
import SettingsPage from './pages/SettingsPage'
import TaxPage from './pages/TaxPage'
import SchedulePage from './pages/SchedulePage'

export default function App() {
  return (
    <ClientsProvider>
    <DailyNotifier />
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<HomePage />} />
        <Route path="schedule" element={<SchedulePage />} />
        <Route path="clients" element={<ClientsLayout />}>
          <Route index element={<ClientsIndexPane />} />
          <Route path="new" element={<ClientForm key="new" />} />
          <Route path=":clientId" element={<ClientDetail />} />
          <Route path=":clientId/edit" element={<ClientForm key="edit" />} />
        </Route>
        <Route path="ledger" element={<LedgerPage />} />
        <Route path="ledger/import" element={<CardImportPage />} />
        <Route path="more" element={<MorePage />} />
        <Route path="more/mail" element={<MailPage />} />
        <Route path="more/tax" element={<TaxPage />} />
        <Route path="more/settings" element={<SettingsPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
    </ClientsProvider>
  )
}
