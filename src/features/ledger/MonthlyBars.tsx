import { useEffect, useId, useRef, useState } from 'react'
import { won } from '../../lib/clients'
import styles from './ledger.module.css'

export type BarDatum = { label: string; sales: number; expense: number }

/** 매출·경비 시리즈 색 (dataviz 검증: CVD ΔE 29.8 통과, 경비색 대비 2.97:1 → 범례·표 보기 제공) */
const SERIES = [
  { key: 'sales', name: '매출', color: '#4568E8' },
  { key: 'expense', name: '경비', color: '#E07B39' },
] as const

const niceMax = (v: number) => {
  if (v <= 0) return 1
  const p = 10 ** Math.floor(Math.log10(v))
  const n = v / p
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p
}

const short = (n: number) =>
  n >= 100_000_000 ? `${+(n / 100_000_000).toFixed(1)}억` : n >= 10_000 ? `${Math.round(n / 10_000).toLocaleString('ko-KR')}만` : `${n}`

type Props = {
  data: BarDatum[]
  /** 강조할 막대 인덱스 (선택한 월) */
  highlight?: number
  height?: number
  title: string
  /** 홈 요약 카드처럼 어두운 배경 위 */
  onDark?: boolean
}

/** 월별 매출·경비 묶은 막대 (한 축, 0 기준선, 4px 둥근 끝, 막대 사이 2px 간격, 탭/호버 툴팁, 표 보기) */
export default function MonthlyBars({ data, highlight, height = 180, title, onDark }: Props) {
  const [hover, setHover] = useState<number | null>(null)
  const [table, setTable] = useState(false)
  const tableId = useId()
  // 실제 표시 폭으로 그려 글자 크기가 줄어들지 않도록 함
  const wrapRef = useRef<HTMLDivElement>(null)
  const [W, setW] = useState(360)
  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setW(Math.max(240, Math.round(e.contentRect.width))))
    ro.observe(el)
    return () => ro.disconnect()
  }, [table])
  const H = height
  const pad = { l: 44, r: 4, t: 10, b: 22 }
  const plotW = W - pad.l - pad.r
  const plotH = H - pad.t - pad.b
  const max = niceMax(Math.max(...data.flatMap((d) => [d.sales, d.expense]), 0))
  const ticks = [0, max / 2, max]
  const slot = plotW / data.length
  const barW = Math.max(4, Math.min(16, (slot - 8) / 2 - 1))
  const y = (v: number) => pad.t + plotH - (v / max) * plotH
  const empty = data.every((d) => !d.sales && !d.expense)
  const active = hover ?? null

  const bar = (x: number, v: number, color: string, dim: boolean) => {
    if (v <= 0) return null
    const top = y(v)
    const h = pad.t + plotH - top
    const r = Math.min(4, barW / 2, h)
    return (
      <path
        d={`M${x},${pad.t + plotH} V${top + r} Q${x},${top} ${x + r},${top} H${x + barW - r} Q${x + barW},${top} ${x + barW},${top + r} V${pad.t + plotH} Z`}
        fill={color}
        opacity={dim ? 0.35 : 1}
      />
    )
  }

  return (
    <figure className={`${styles.chart} ${onDark ? styles.chartDark : ''}`} aria-label={title}>
      <div className={styles.chartHead}>
        <div className={styles.legend}>
          {SERIES.map((s) => (
            <span key={s.key}>
              <i style={{ background: s.color }} aria-hidden="true" />
              {s.name}
            </span>
          ))}
        </div>
        <button
          type="button"
          className={styles.tableToggle}
          aria-expanded={table}
          aria-controls={tableId}
          onClick={() => setTable((v) => !v)}
        >
          {table ? '그래프로 보기' : '표로 보기'}
        </button>
      </div>

      {table ? (
        <table id={tableId} className={styles.table}>
          <caption className="sr-only">{title}</caption>
          <thead>
            <tr>
              <th scope="col">월</th>
              <th scope="col">매출</th>
              <th scope="col">경비</th>
            </tr>
          </thead>
          <tbody>
            {data.map((d, i) => (
              <tr key={d.label} className={i === highlight ? styles.rowOn : ''}>
                <th scope="row">{d.label}</th>
                <td>{won(d.sales)}</td>
                <td>{won(d.expense)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className={styles.plotWrap} ref={wrapRef}>
          <svg viewBox={`0 0 ${W} ${H}`} className={styles.svg} role="img" aria-label={`${title} 막대그래프`}>
            {ticks.map((t) => (
              <g key={t}>
                <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} className={t === 0 ? styles.baseline : styles.grid} />
                <text x={pad.l - 6} y={y(t) + 4} textAnchor="end" className={styles.axis}>
                  {short(t)}
                </text>
              </g>
            ))}
            {data.map((d, i) => {
              const cx = pad.l + slot * i + slot / 2
              const dim = active !== null && active !== i
              return (
                <g key={d.label}>
                  {i === highlight && (
                    <rect x={cx - slot / 2 + 2} y={pad.t} width={slot - 4} height={plotH} rx={6} className={styles.hl} />
                  )}
                  {bar(cx - barW - 1, d.sales, SERIES[0].color, dim)}
                  {bar(cx + 1, d.expense, SERIES[1].color, dim)}
                  <text x={cx} y={H - 6} textAnchor="middle" className={styles.axis}>
                    {slot < 30 ? d.label.replace('월', '') : d.label}
                  </text>
                  {/* 막대보다 넓은 터치 영역 */}
                  <rect
                    x={cx - slot / 2}
                    y={pad.t}
                    width={slot}
                    height={plotH + pad.b}
                    fill="transparent"
                    onMouseEnter={() => setHover(i)}
                    onMouseLeave={() => setHover(null)}
                    onClick={() => setHover((h) => (h === i ? null : i))}
                  />
                </g>
              )
            })}
          </svg>
          {empty && <div className={styles.emptyPlot}>아직 기록이 없습니다</div>}
          {active !== null && (
            <div
              className={styles.tooltip}
              // 양 끝 막대에서도 말풍선이 그래프 밖으로 나가 화면이 넓어지지 않도록 안쪽으로 고정
              style={{ left: `clamp(80px, ${((pad.l + slot * active + slot / 2) / W) * 100}%, calc(100% - 80px))` }}
              role="status"
            >
              <strong>{data[active].label}</strong>
              <span>
                <i style={{ background: SERIES[0].color }} /> 매출 {won(data[active].sales)}
              </span>
              <span>
                <i style={{ background: SERIES[1].color }} /> 경비 {won(data[active].expense)}
              </span>
            </div>
          )}
        </div>
      )}
    </figure>
  )
}
