import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useAuth } from '../../features/auth/AuthProvider'
import { useAlerts } from '../../features/home/useAlerts'
import { daysUntil, formatDday, formatShortDate } from '../../lib/dates'
import { BellIcon } from '../icons'
import styles from './AppShell.module.css'

/** 배지에 셀 범위: 지난 일 + 7일 이내 */
const BADGE_DAYS = 7

/** 상단 바 알림: 임박·지난 일정 건수 배지 + 누르면 목록 (홈 배너와 같은 알림 목록) */
export default function AlertsButton() {
  const { user } = useAuth()
  const [today] = useState(() => new Date())
  const { items, days } = useAlerts(user?.uid ?? '', today)
  const [open, setOpen] = useState(false)
  const boxRef = useRef<HTMLDivElement>(null)
  const { pathname } = useLocation()

  const urgent = items.filter((x) => daysUntil(x.date, today) <= BADGE_DAYS).length

  // 다른 화면으로 이동하면 닫기
  const [lastPath, setLastPath] = useState(pathname)
  if (lastPath !== pathname) {
    setLastPath(pathname)
    setOpen(false)
  }

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    const onDown = (e: PointerEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onDown)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onDown)
    }
  }, [open])

  return (
    <div className={styles.alertsBox} ref={boxRef}>
      <button
        type="button"
        className={styles.iconButton}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((o) => !o)}
      >
        <BellIcon aria-hidden="true" />
        <span className="sr-only">알림</span>
        {urgent > 0 && (
          <span className={styles.badge}>
            {urgent > 9 ? '9+' : urgent}
            <span className="sr-only">건 (7일 이내·지난 일정)</span>
          </span>
        )}
      </button>
      {open && (
        <div className={styles.alertsPanel} role="dialog" aria-label="알림 목록">
          <div className={styles.alertsHead}>
            <strong>알림</strong>
            <span>{days}일 이내 · 지난 일정</span>
          </div>
          {items.length === 0 ? (
            <p className={styles.alertsEmpty}>다가오는 일정이 없습니다.</p>
          ) : (
            <ul className={styles.alertsList}>
              {items.map((x) => {
                const d = daysUntil(x.date, today)
                return (
                  <li key={x.id}>
                    <div>
                      <b>{x.title}</b>
                      <small>
                        {formatShortDate(x.date)}
                        {x.detail ? ` · ${x.detail}` : ''}
                      </small>
                    </div>
                    <span className={`${styles.dday} ${d < 0 ? styles.ddayLate : d <= BADGE_DAYS ? styles.ddaySoon : ''}`}>
                      {d < 0 ? `${-d}일 지남` : formatDday(d)}
                    </span>
                  </li>
                )
              })}
            </ul>
          )}
          <div className={styles.alertsFoot}>
            <Link to="/schedule">일정에서 보기</Link>
            <Link to="/more/settings">알림 설정</Link>
          </div>
        </div>
      )}
    </div>
  )
}
