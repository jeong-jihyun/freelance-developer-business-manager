import type { ComponentType, SVGProps } from 'react'
import { CalendarIcon, ClientsIcon, HomeIcon, LedgerIcon, MoreIcon } from '../icons'

export type TabItem = {
  path: string
  label: string
  /** 앱바에 표시할 화면 제목 */
  title: string
  /** UI 설계서 화면 ID */
  screenId: string
  Icon: ComponentType<SVGProps<SVGSVGElement> & { size?: number }>
}

/** UI 설계서 2. 정보 구조 및 하단 탭 (5개) */
export const TABS: TabItem[] = [
  { path: '/', label: '홈', title: '홈', screenId: 'UI-01', Icon: HomeIcon },
  { path: '/schedule', label: '일정', title: '일정 관리', screenId: 'UI-02', Icon: CalendarIcon },
  { path: '/clients', label: '거래처', title: '거래처', screenId: 'UI-03', Icon: ClientsIcon },
  { path: '/ledger', label: '장부', title: '매출·경비 장부', screenId: 'UI-05', Icon: LedgerIcon },
  { path: '/more', label: '더보기', title: '더보기', screenId: 'UI-06~08', Icon: MoreIcon },
]
