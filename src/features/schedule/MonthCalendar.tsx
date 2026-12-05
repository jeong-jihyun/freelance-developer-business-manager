import { ChevronRightIcon } from '../../components/icons'
import { WEEKDAYS, formatYM, toYMD, type YM, type YMD } from '../../lib/dates'
import { FEED_LABEL, type FeedItem, type FeedKind } from '../../lib/calendarFeed'
import homeStyles from '../home/home.module.css'
import styles from './schedule.module.css'

const KIND_ORDER: FeedKind[] = ['tax', 'invoice', 'payDue', 'paid', 'contractEnd', 'mail', 'custom']

type Props = {
  ym: YM
  today: YMD
  selected: YMD
  byDate: Map<YMD, FeedItem[]>
  onSelect: (d: YMD) => void
  onMonth: (delta: number | 'today') => void
}

/** UI-02 월간 달력 (일요일 시작 6주) */
export default function MonthCalendar({ ym, today, selected, byDate, onSelect, onMonth }: Props) {
  const [y, m] = ym.split('-').map(Number)
  const first = new Date(y, m - 1, 1)
  const start = new Date(y, m - 1, 1 - first.getDay())
  const cells = Array.from({ length: 42 }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i))
  const thisMonth = today.slice(0, 7)

  return (
    <div>
      <div className={styles.calHead}>
        <h2 className={styles.calTitle} aria-live="polite">
          {formatYM(ym)}
        </h2>
        <div className={homeStyles.monthNav}>
          {ym !== thisMonth && (
            <button type="button" className={homeStyles.thisMonth} onClick={() => onMonth('today')}>
              오늘
            </button>
          )}
          <button type="button" className={homeStyles.monthBtn} aria-label="이전 달" onClick={() => onMonth(-1)}>
            <ChevronRightIcon size={20} style={{ transform: 'rotate(180deg)' }} />
          </button>
          <button type="button" className={homeStyles.monthBtn} aria-label="다음 달" onClick={() => onMonth(1)}>
            <ChevronRightIcon size={20} />
          </button>
        </div>
      </div>

      <div className={styles.weekdays} aria-hidden="true">
        {WEEKDAYS.map((w, i) => (
          <span key={w} className={i === 0 ? styles.sun : i === 6 ? styles.sat : ''}>
            {w}
          </span>
        ))}
      </div>

      <div className={styles.grid} role="group" aria-label={`${formatYM(ym)} 달력`}>
        {cells.map((d) => {
          const key = toYMD(d)
          const items = byDate.get(key) ?? []
          const outside = d.getMonth() !== m - 1
          const kinds = [...new Set(items.map((x) => (x.overdue ? 'overdue' : x.kind)))]
            .sort((a, b) => KIND_ORDER.indexOf(a as FeedKind) - KIND_ORDER.indexOf(b as FeedKind))
            .slice(0, 3)
          const cls = [
            styles.cell,
            outside ? styles.outside : '',
            key === today ? styles.today : '',
            key === selected ? styles.selected : '',
          ].join(' ')
          const dow = d.getDay()
          return (
            <button
              key={key}
              type="button"
              className={cls}
              aria-pressed={key === selected}
              onClick={() => onSelect(key)}
            >
              <span
                className={styles.dayNum}
                style={!outside && key !== selected ? { color: dow === 0 ? 'var(--color-danger)' : undefined } : undefined}
              >
                {d.getDate()}
              </span>
              {/* 화면에 보이는 숫자로 시작하는 이름 (음성 안내: "29 (11월 29일, 일정 1개, 오늘)") */}
              <span className="sr-only">
                {` (${d.getMonth() + 1}월 ${d.getDate()}일${items.length ? `, 일정 ${items.length}개` : ''}${key === today ? ', 오늘' : ''})`}
              </span>
              <span className={styles.dots} aria-hidden="true">
                {kinds.map((k) => (
                  <span key={k} className={`${styles.dot} ${styles[`k-${k}`]}`} />
                ))}
              </span>
            </button>
          )
        })}
      </div>

      <div className={styles.legend} aria-label="점 색상 안내">
        {KIND_ORDER.map((k) => (
          <span key={k}>
            <i className={`${styles.dot} ${styles[`k-${k}`]}`} aria-hidden="true" />
            {FEED_LABEL[k]}
          </span>
        ))}
        <span>
          <i className={`${styles.dot} ${styles['k-overdue']}`} aria-hidden="true" />
          입금 지연·마감 지남
        </span>
      </div>
    </div>
  )
}
