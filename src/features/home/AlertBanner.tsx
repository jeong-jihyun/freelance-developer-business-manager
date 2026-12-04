import { useMemo } from 'react'
import { StatusChip } from '../../components/ui'
import { daysUntil, formatDday, formatShortDate } from '../../lib/dates'
import { getUpcomingTaxEvents } from '../../lib/taxCalendar'
import styles from './home.module.css'

/** 알림 표시 범위 (사용자 결정: 30일 전부터) */
export const ALERT_WINDOW_DAYS = 30
/** 이 일수 이내는 주의 색으로 강조 */
const URGENT_DAYS = 7

/** 앱 내 알림 배너 (FR-010: 권한 없이도 앱 안에서 임박 일정 표시) */
/** 세무 일정 외에 화면에서 계산해 넣는 알림 (예: 세금계산서 미발행 거래처) */
export type ExtraAlert = { id: string; title: string; sub: string; date: string }

export default function AlertBanner({ today, extra = [] }: { today: Date; extra?: ExtraAlert[] }) {
  const tax = useMemo(() => getUpcomingTaxEvents(today, ALERT_WINDOW_DAYS), [today])
  const events = useMemo(
    () =>
      [
        ...extra.map((x) => ({ id: x.id, title: x.title, detail: x.sub, date: x.date, baseDate: x.date })),
        ...tax,
      ].sort((a, b) => a.date.localeCompare(b.date)),
    [extra, tax],
  )
  const urgent = events.some((e) => daysUntil(e.date, today) <= URGENT_DAYS)

  return (
    <section
      className={`${styles.alerts} ${urgent ? '' : styles.alertsCalm}`}
      aria-label="다가오는 세무 일정"
    >
      <div className={styles.alertsHead}>
        <span>{urgent ? '⚠ 기한이 다가오는 일정' : '다가오는 세무 일정'}</span>
        <span style={{ fontWeight: 600 }}>{ALERT_WINDOW_DAYS}일 이내</span>
      </div>

      {events.length === 0 ? (
        <p className={styles.alertSub} style={{ margin: '4px 0' }}>
          앞으로 {ALERT_WINDOW_DAYS}일 안에 예정된 세무 일정이 없습니다.
        </p>
      ) : (
        <ul className={styles.alertList}>
          {events.map((e) => {
            const d = daysUntil(e.date, today)
            const shifted = e.date !== e.baseDate
            return (
              <li key={e.id} className={styles.alertItem}>
                <div className={styles.alertText}>
                  <div className={styles.alertTitle}>{e.title}</div>
                  <div className={styles.alertSub}>
                    {formatShortDate(e.date)}
                    {shifted && ' · 휴일로 연장'} · {e.detail}
                  </div>
                </div>
                <StatusChip tone={d === 0 ? 'danger' : d <= URGENT_DAYS ? 'warning' : 'neutral'}>
                  {formatDday(d)}
                </StatusChip>
              </li>
            )
          })}
        </ul>
      )}

      <p className={styles.disclaimer}>
        일반적인 기한 안내입니다. 고지 여부·과세유형에 따라 다를 수 있으니 홈택스 공지로 확인하세요.
      </p>
    </section>
  )
}
