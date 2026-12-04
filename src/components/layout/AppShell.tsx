import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { BellIcon } from '../icons'
import { TABS } from './navigation'
import styles from './AppShell.module.css'

function useCurrentTab() {
  const { pathname } = useLocation()
  return (
    TABS.find((t) => (t.path === '/' ? pathname === '/' : pathname.startsWith(t.path))) ?? TABS[0]
  )
}

function Brand({ className }: { className?: string }) {
  return (
    <div className={`${styles.brand} ${className ?? ''}`}>
      <span className={styles.brandMark} aria-hidden="true" />
      <span className={styles.brandText}>
        DevBiz Manager
        <small>프리랜서 사업자 관리</small>
      </span>
    </div>
  )
}

/**
 * 반응형 앱 셸 (디자인 시스템 5. 반응형)
 * - 320~767px: 단일 컬럼 + 하단 탭
 * - 768~1023px: 좌측 세로 메뉴(아이콘+레이블) + 카드 2열
 * - 1024px 이상: 좌측 내비게이션(로고 포함) + 본문 최대폭 1120px
 */
export default function AppShell() {
  const tab = useCurrentTab()
  const isHome = tab.path === '/'

  return (
    <div className={styles.frame}>
      <a className={styles.skip} href="#main">
        본문으로 건너뛰기
      </a>

      <nav className={styles.nav} aria-label="주요 메뉴">
        <Brand className={styles.navBrand} />
        <div className={styles.navItems}>
          {TABS.map(({ path, label, Icon }) => (
            <NavLink
              key={path}
              to={path}
              end={path === '/'}
              className={({ isActive }) => (isActive ? `${styles.tab} ${styles.active}` : styles.tab)}
            >
              <Icon size={23} />
              <span>{label}</span>
            </NavLink>
          ))}
        </div>
      </nav>

      <div className={styles.body}>
        <header className={styles.appbar}>
          {isHome ? <Brand className={styles.appbarBrand} /> : null}
          <h1 className={`${styles.title} ${isHome ? styles.homeTitle : ''}`}>{tab.title}</h1>
          <button type="button" className={styles.iconButton} aria-label="알림 (준비 중)" disabled>
            <BellIcon />
          </button>
        </header>

        <main id="main" className={styles.main} tabIndex={-1}>
          <Outlet />
        </main>
      </div>
    </div>
  )
}
