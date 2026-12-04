import { Outlet, useMatch } from 'react-router-dom'
import { ClientsIcon } from '../../components/icons'
import { Card, EmptyState, PageHeader } from '../../components/ui'
import { WIDE_QUERY, useMediaQuery } from '../../hooks/useMediaQuery'
import ClientList from './ClientList'
import styles from './clients.module.css'

/**
 * 거래처 화면 레이아웃
 * - 폰: 목록(/clients) ↔ 상세·폼(/clients/:id) 화면 전환
 * - 600px 이상(펼친 폴더블·태블릿·PC): 왼쪽 목록 + 오른쪽 상세
 */
export default function ClientsLayout() {
  const wide = useMediaQuery(WIDE_QUERY)
  const atIndex = !!useMatch('/clients')

  return (
    <>
      {(wide || atIndex) && (
        <PageHeader title="거래처" description="거래처별 계약 정보와 월 청구·세금계산서 발행·입금 상태를 관리합니다." />
      )}
      {wide ? (
        <div className={styles.layout}>
          <aside className={styles.listPane} aria-label="거래처 목록">
            <ClientList />
          </aside>
          <section aria-label="거래처 상세">
            <Outlet />
          </section>
        </div>
      ) : atIndex ? (
        <ClientList />
      ) : (
        <Outlet />
      )}
    </>
  )
}

/** 넓은 화면에서 거래처를 고르기 전 오른쪽 영역 */
export function ClientsIndexPane() {
  const wide = useMediaQuery(WIDE_QUERY)
  if (!wide) return null
  return (
    <Card>
      <EmptyState
        icon={<ClientsIcon size={26} />}
        title="거래처를 선택하세요"
        text="왼쪽 목록에서 거래처를 고르면 상세 정보와 계약 체크가 이곳에 표시됩니다."
      />
    </Card>
  )
}
