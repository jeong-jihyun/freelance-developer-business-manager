import { useAuth } from '../features/auth/AuthProvider'
import { isFirebaseConfigured } from '../lib/firebase'
import styles from './LoginPage.module.css'

function GoogleMark() {
  return (
    <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  )
}

export default function LoginPage() {
  const { signInWithGoogle, signingIn, error } = useAuth()

  return (
    <div className={styles.wrap}>
      <main className={styles.panel}>
        <div className={styles.logo} aria-hidden="true" />
        <h1 className={styles.title}>DevBiz Manager</h1>
        <p className={styles.lead}>
          프리랜서 개발자의 월간 업무, 거래처, 장부, 세금 일정을
          <br />
          한곳에서 관리하세요.
        </p>

        <ul className={styles.points}>
          <li>이번 달 할 일과 세금계산서·입금 확인</li>
          <li>거래처별 월 청구 금액과 계약 체크</li>
          <li>매출·경비 기록과 신고 일정 알림</li>
        </ul>

        <button
          type="button"
          className={styles.google}
          onClick={signInWithGoogle}
          disabled={signingIn || !isFirebaseConfigured}
          aria-busy={signingIn}
        >
          <GoogleMark />
          {signingIn ? '로그인 중…' : 'Google로 계속하기'}
        </button>

        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
        {!isFirebaseConfigured && (
          <p className={styles.error} role="alert">
            서비스 설정이 완료되지 않아 로그인할 수 없습니다.
          </p>
        )}

        <p className={styles.notice}>
          로그인하면 입력한 데이터가 본인 계정에만 저장됩니다. 세금 계산 결과는 참고용이며
          신고 전 공식 자료로 확인해야 합니다.
        </p>
      </main>
    </div>
  )
}
