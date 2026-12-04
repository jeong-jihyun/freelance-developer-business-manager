import { won } from '../../lib/clients'
import { formatYM, type YM } from '../../lib/dates'
import type { MonthTotals } from '../../lib/billing'
import styles from './home.module.css'

/**
 * 이번 달 사업 현황 요약
 * - 매출: 확정된 공급가액 합계 (VAT 제외, 3.3% 거래처는 세전 지급액) — 5단계 연결
 * - 경비: 7단계(장부), 예상 세금: 8단계(세금 계산)에서 연결
 */
export default function SummaryCard({ ym, totals }: { ym: YM; totals: MonthTotals }) {
  const metrics = [
    { label: '매출', value: totals.count ? won(totals.supply) : '—' },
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
          <div key={m.label} style={{ minWidth: 0 }}>
            <div className={styles.metricLabel}>{m.label}</div>
            <div className={styles.metricValue}>{m.value}</div>
          </div>
        ))}
      </div>
      <div className={styles.summaryNote}>
        {totals.count ? (
          <>
            매출은 확정된 공급가액 합계(부가세 제외)입니다. 받은 부가세 {won(totals.vat)}
            {totals.withholding ? ` · 원천징수 ${won(totals.withholding)}` : ''}는 별도입니다.
          </>
        ) : (
          '아직 확정된 청구가 없습니다. 아래 거래처 청구에서 금액을 확정하면 매출이 표시됩니다.'
        )}
        <br />
        경비는 7단계, 예상 세금은 8단계에서 연결됩니다.
      </div>
    </section>
  )
}
