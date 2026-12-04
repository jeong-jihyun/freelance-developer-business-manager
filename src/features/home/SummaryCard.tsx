import { won } from '../../lib/clients'
import { formatYM, type YM } from '../../lib/dates'
import type { PeriodSum } from '../../lib/ledger'
import MonthlyBars, { type BarDatum } from '../ledger/MonthlyBars'
import styles from './home.module.css'

type Props = {
  ym: YM
  /** 선택한 월 집계 (매출 = 확정 청구 + 기타 매출, 경비 = 결제 합계) */
  month: PeriodSum
  hasData: boolean
  /** 선택한 월이 속한 연도의 월별 데이터 */
  bars: BarDatum[]
}

/**
 * 이번 달 사업 현황 요약
 * - 매출(5·7단계), 경비(7단계) 연결 / 예상 세금은 8단계에서 연결
 */
export default function SummaryCard({ ym, month, hasData, bars }: Props) {
  const metrics = [
    { label: '매출', value: hasData ? won(month.sales) : '—' },
    { label: '경비', value: hasData ? won(month.expense) : '—' },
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
      <MonthlyBars
        onDark
        height={150}
        title={`${ym.slice(0, 4)}년 월별 매출·경비`}
        data={bars}
        highlight={Number(ym.slice(5)) - 1}
      />
      <div className={styles.summaryNote} style={{ marginTop: 10 }}>
        {hasData ? (
          <>
            매출은 공급가액(부가세 제외), 경비는 결제 합계입니다. 받은 부가세 {won(month.vatOut)}
            {month.withholding ? ` · 원천징수 ${won(month.withholding)}` : ''}는 별도입니다.
          </>
        ) : (
          '아직 이 달 기록이 없습니다. 거래처 청구를 확정하거나 장부에 경비를 입력하면 표시됩니다.'
        )}{' '}
        예상 세금은 8단계에서 연결됩니다.
      </div>
    </section>
  )
}
