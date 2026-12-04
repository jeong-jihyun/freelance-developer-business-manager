import type { ReactNode } from 'react'
import LoginPage from '../../pages/LoginPage'
import { useAuth } from './AuthProvider'
import styles from './auth.module.css'

/** 로그인 필수: 로그인 전에는 로그인 화면만 보여줍니다. */
export default function RequireAuth({ children }: { children: ReactNode }) {
  const { user, initializing } = useAuth()

  if (initializing) {
    return (
      <div className={styles.splash} role="status" aria-live="polite">
        <span className={styles.spinner} aria-hidden="true" />
        <span>로그인 상태를 확인하고 있습니다…</span>
      </div>
    )
  }

  if (!user) return <LoginPage />
  return <>{children}</>
}
