import { Navigate, Route, Routes } from 'react-router-dom'
import AppShell from './components/layout/AppShell'
import { CalendarIcon, LedgerIcon } from './components/icons'
import ClientDetail from './features/clients/ClientDetail'
import ClientForm from './features/clients/ClientForm'
import { ClientsProvider } from './features/clients/ClientsContext'
import ClientsLayout, { ClientsIndexPane } from './features/clients/ClientsLayout'
import HomePage from './pages/HomePage'
import MorePage from './pages/MorePage'
import PlaceholderPage from './pages/PlaceholderPage'

export default function App() {
  return (
    <ClientsProvider>
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<HomePage />} />
        <Route
          path="schedule"
          element={
            <PlaceholderPage
              eyebrow="UI-02 · 일정"
              title="일정 관리"
              description="세무 신고 일정과 마감일을 달력에서 확인합니다."
              icon={<CalendarIcon size={26} />}
              stageNo={6}
              features={['월간 달력', '세무 일정·D-day', '사업 시작 체크리스트']}
            />
          }
        />
        <Route path="clients" element={<ClientsLayout />}>
          <Route index element={<ClientsIndexPane />} />
          <Route path="new" element={<ClientForm key="new" />} />
          <Route path=":clientId" element={<ClientDetail />} />
          <Route path=":clientId/edit" element={<ClientForm key="edit" />} />
        </Route>
        <Route
          path="ledger"
          element={
            <PlaceholderPage
              eyebrow="UI-05 · 장부"
              title="매출·경비 장부"
              description="매출과 경비를 기록하고 반기별로 집계합니다."
              icon={<LedgerIcon size={26} />}
              stageNo={7}
              features={['매출·경비 입력', '1기·2기 집계', '연간 합계']}
            />
          }
        />
        <Route path="more" element={<MorePage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
    </ClientsProvider>
  )
}
