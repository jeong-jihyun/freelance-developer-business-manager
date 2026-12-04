import { useState } from 'react'
import { ChevronRightIcon } from '../components/icons'
import { CardGrid } from '../components/ui'
import { useAuth } from '../features/auth/AuthProvider'
import AlertBanner from '../features/home/AlertBanner'
import MonthlyChecklist from '../features/home/MonthlyChecklist'
import SummaryCard from '../features/home/SummaryCard'
import styles from '../features/home/home.module.css'
import { addMonths, formatLongToday, formatYM, toYM } from '../lib/dates'

/** UI-01 홈: 인사말 · 알림 배너 · 월 선택 · 요약 카드 · 월간 체크리스트 */
export default function HomePage() {
  const { user } = useAuth()
  // 화면을 연 시점의 오늘 날짜 (렌더마다 바뀌지 않도록 한 번만 계산)
  const [today] = useState(() => new Date())
  const thisMonth = toYM(today)
  const [ym, setYm] = useState(thisMonth)
  const name = user?.displayName?.trim()

  return (
    <>
      <div className={styles.greeting}>
        <p className={styles.hello}>안녕하세요{name ? `, ${name}님` : ''}</p>
        <p className={styles.today}>{formatLongToday(today)}</p>
      </div>

      <AlertBanner today={today} />

      <div className={styles.monthBar}>
        <h2 className={styles.monthLabel} aria-live="polite">
          {formatYM(ym)}
        </h2>
        <div className={styles.monthNav}>
          {ym !== thisMonth && (
            <button type="button" className={styles.thisMonth} onClick={() => setYm(thisMonth)}>
              이번 달
            </button>
          )}
          <button
            type="button"
            className={styles.monthBtn}
            aria-label="이전 달"
            onClick={() => setYm((v) => addMonths(v, -1))}
          >
            <ChevronRightIcon size={20} style={{ transform: 'rotate(180deg)' }} />
          </button>
          <button
            type="button"
            className={styles.monthBtn}
            aria-label="다음 달"
            onClick={() => setYm((v) => addMonths(v, 1))}
          >
            <ChevronRightIcon size={20} />
          </button>
        </div>
      </div>

      <CardGrid>
        <SummaryCard ym={ym} />
        {user && <MonthlyChecklist uid={user.uid} ym={ym} />}
      </CardGrid>
    </>
  )
}
