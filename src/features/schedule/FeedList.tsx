import { Link } from 'react-router-dom'
import { StatusChip } from '../../components/ui'
import { FEED_LABEL, type FeedItem } from '../../lib/calendarFeed'
import { daysUntil, formatDday, formatShortDate, parseYMD, type YMD } from '../../lib/dates'
import type { CalendarEvent } from '../../lib/schema'
import { kindClass } from './kindClass'
import styles from './schedule.module.css'

type Props = {
  items: FeedItem[]
  today: YMD
  /** 날짜 소제목으로 묶어서 보기 (다가오는 일정) */
  groupByDate?: boolean
  showDday?: boolean
  onEdit?: (e: CalendarEvent) => void
  onDelete?: (e: CalendarEvent) => void
}

export default function FeedList({ items, today, groupByDate, showDday, onEdit, onDelete }: Props) {
  return (
    <ul className={styles.items}>
      {items.map((f, i) => {
        const head = groupByDate && (i === 0 || items[i - 1].date !== f.date) ? formatShortDate(f.date) : null
        const d = daysUntil(f.date, parseYMD(today))
        return (
          <li key={f.id} style={{ display: 'contents' }}>
            {head && <p className={styles.dateHead}>{head}</p>}
            <div className={styles.item}>
              <span className={`${styles.bar} ${kindClass(f)}`} aria-hidden="true" />
              <div className={styles.itemMain}>
                <div className={styles.itemKind}>{f.overdue ? (f.kind === 'mail' ? '마감 지남' : '입금 지연') : FEED_LABEL[f.kind]}</div>
                <div className={styles.itemTitle}>{f.link ? <Link to={f.link}>{f.title}</Link> : f.title}</div>
                {f.sub && <div className={styles.itemSub}>{f.sub}</div>}
              </div>
              <div className={styles.itemAside}>
                {showDday && (
                  <StatusChip tone={f.overdue || d === 0 ? 'danger' : d <= 7 ? 'warning' : 'neutral'}>
                    {formatDday(d)}
                  </StatusChip>
                )}
                {f.event && onEdit && (
                  <button type="button" className={styles.linkBtn} onClick={() => onEdit(f.event!)}>
                    수정
                  </button>
                )}
                {f.event && onDelete && (
                  <button
                    type="button"
                    className={`${styles.linkBtn} ${styles.linkBtnDanger}`}
                    onClick={() => onDelete(f.event!)}
                  >
                    삭제
                  </button>
                )}
              </div>
            </div>
          </li>
        )
      })}
    </ul>
  )
}
