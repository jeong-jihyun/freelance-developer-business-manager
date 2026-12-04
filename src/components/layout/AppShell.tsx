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

export default function AppShell() {
  const tab = useCurrentTab()

  return (
    <div className={styles.frame}>
      <a className={styles.skip} href="#main">
        본문으로 건너뛰기
      </a>

      <header className={styles.appbar}>
        {tab.path === '/' ? (
          <div className={styles.brand}>
            <span className={styles.brandMark} aria-hidden="true" />
            <span>
              DevBiz Manager
              <small>프리랜서 사업자 관리</small>
            </span>
          </div>
        ) : (
          <h1 className={styles.title}>{tab.title}</h1>
        )}
        <button type="button" className={styles.iconButton} aria-label="알림 (준비 중)" disabled>
          <BellIcon />
        </button>
      </header>

      <main id="main" className={styles.main} tabIndex={-1}>
        <Outlet />
      </main>

      <nav className={styles.tabbar} aria-label="주요 메뉴">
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
      </nav>
    </div>
  )
}
