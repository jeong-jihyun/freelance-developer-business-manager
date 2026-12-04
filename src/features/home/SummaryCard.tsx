import { formatYM, type YM } from '../../lib/dates'
import styles from './home.module.css'

/**
 * 이번 달 사업 현황 요약 (틀)
 * 매출은 5단계(월별 청구), 경비는 7단계(장부), 예상 세금은 8단계(세금 계산)에서 실제 값이 연결됩니다.
 */
export default function SummaryCard({ ym }: { ym: YM }) {
  const metrics = [
    { label: '매출', value: '—' },
    { label: '경비', value: '—' },
    { label: '예상 세금', value: '—' },
  ]
  return (
    <section className={styles.summary} aria-label={`${formatYM(ym)} 사업 현황 요약`}>
      <div className={styles.summaryHead}>
        <span>이번 달 사업 현황</span>
        <span style={{ fontSize: 12, opacity: 0.85 }}>{formatYM(ym)}</span>
      </div>
      <div className={styles.summaryMetrics}>
        {metrics.map((m) => (
          <div key={m.label}>
            <div className={styles.metricLabel}>{m.label}</div>
            <div className={styles.metricValue}>{m.value}</div>
          </div>
        ))}
      </div>
      <div className={styles.summaryNote}>
        아직 입력된 금액이 없습니다. 거래처 청구(5단계)와 경비 장부(7단계)가 준비되면 이곳에 월별 매출·경비와
        그래프가 표시됩니다.
      </div>
    </section>
  )
}
