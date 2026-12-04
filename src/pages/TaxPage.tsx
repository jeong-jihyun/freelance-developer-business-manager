import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronRightIcon } from '../components/icons'
import { Card, CardGrid, PageHeader } from '../components/ui'
import { Button, TextField } from '../components/ui/form'
import { useAuth } from '../features/auth/AuthProvider'
import { useClients } from '../features/clients/ClientsContext'
import homeStyles from '../features/home/home.module.css'
import ledgerStyles from '../features/ledger/ledger.module.css'
import styles from '../features/more/more.module.css'
import { digitsOnly, formatAmountInput, won } from '../lib/clients'
import { useDocData, useYearCollection } from '../lib/db'
import { formatShortDate, toYM } from '../lib/dates'
import { getDb } from '../lib/firebase'
import { summarizeYear } from '../lib/ledger'
import { paths, type Expense, type OtherIncome, type UserProfile } from '../lib/schema'
import {
  BASIC_PERSONAL_DEDUCTION,
  TAX_FORMULA_VERSION,
  TAX_RATE_CHECKED_AT,
  estimateIncomeTax,
  estimateTakeHome,
  estimateVat,
  incomeTaxFromLedger,
  vatPeriodOf,
  type TakeHomeMode,
} from '../lib/taxEstimate'
import { doc, serverTimestamp, setDoc } from 'firebase/firestore'

/** 사용자가 입력한 세금 계산 값 (users/{uid}/meta/taxCalc) — 장부에서 오는 값은 저장하지 않습니다 */
type TaxCalcDoc = {
  deduction?: number
  credit?: number
  midPrepaid?: number
  vatPrepaid?: Record<string, number>
  takeHome?: { mode: TakeHomeMode; amount: number; fee: number; insurance: number; expense: number }
}

const SEGMENT_COLOR: Record<string, string> = {
  fee: '#0E9AA7',
  withholding: '#E07B39',
  vat: '#E07B39',
  incomeTax: '#8B5CF6',
  insurance: '#D6409F',
  expense: '#4568E8',
  net: '#16866A',
}

const toNum = (s: string) => Number(digitsOnly(s) || 0)
const fmt = (n: number | undefined) => (n ? n.toLocaleString('ko-KR') : '')

function Money({
  label,
  value,
  onChange,
  hint,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  hint?: string
}) {
  return (
    <TextField
      label={label}
      inputMode="numeric"
      placeholder="0"
      value={value}
      hint={hint}
      onChange={(e) => onChange(formatAmountInput(e.target.value))}
    />
  )
}

function Kv({ label, sub, value, dot }: { label: string; sub?: string; value: string; dot?: string }) {
  return (
    <div className={styles.kv}>
      <span>
        {dot && <i className={styles.dot} style={{ background: dot }} aria-hidden="true" />}
        {label}
        {sub && <span className={styles.kvSub}>{sub}</span>}
      </span>
      <b>{value}</b>
    </div>
  )
}

/** UI-07 세금 추정 계산 (FR-008): 종합소득세 · 부가세(반기) · 월 실수령 — 모두 참고용 */
export default function TaxPage() {
  const { user } = useAuth()
  const uid = user?.uid ?? ''
  const { billings } = useClients()
  const [today] = useState(() => new Date())
  const [year, setYear] = useState(() => today.getFullYear())
  const expenses = useYearCollection<Expense>(uid ? paths.expenses(uid) : null, year)
  const incomes = useYearCollection<OtherIncome>(uid ? paths.incomes(uid) : null, year)
  const saved = useDocData<TaxCalcDoc>(uid ? `${paths.meta(uid)}/taxCalc` : null)
  const profile = useDocData<UserProfile>(uid ? paths.user(uid) : null)
  const sum = useMemo(
    () => summarizeYear(year, billings, expenses.data, incomes.data),
    [year, billings, expenses.data, incomes.data],
  )
  const fromLedger = incomeTaxFromLedger(sum.total)

  /* ---- 입력값: 장부 값은 덮어쓴 경우에만 보관 ---- */
  const [over, setOver] = useState<{ revenue?: string; expense?: string; prepaid?: string }>({})
  const [form, setForm] = useState<{
    deduction: string
    credit: string
    midPrepaid: string
    vatPrepaid: Record<string, string>
    mode: TakeHomeMode
    amount: string
    fee: string
    insurance: string
    monthExpense: string
  } | null>(null)
  const [half, setHalf] = useState<1 | 2>(() => vatPeriodOf(toYM(today)).half)

  // 저장된 값을 처음 한 번 불러와 입력 칸에 채움
  const loaded = !saved.loading && !profile.loading
  const f =
    form ??
    (loaded
      ? {
          deduction: fmt(saved.data?.deduction ?? BASIC_PERSONAL_DEDUCTION),
          credit: fmt(saved.data?.credit),
          midPrepaid: fmt(saved.data?.midPrepaid),
          vatPrepaid: Object.fromEntries(Object.entries(saved.data?.vatPrepaid ?? {}).map(([k, v]) => [k, fmt(v)])),
          mode: saved.data?.takeHome?.mode ?? (profile.data?.businessType === 'sole_proprietor' ? 'business' : 'freelancer'),
          amount: fmt(saved.data?.takeHome?.amount),
          fee: fmt(saved.data?.takeHome?.fee),
          insurance: fmt(saved.data?.takeHome?.insurance),
          monthExpense: fmt(saved.data?.takeHome?.expense),
        }
      : null)
  const set = (p: Partial<NonNullable<typeof form>>) => f && setForm({ ...f, ...p })

  // 입력값 자동 저장 (0.8초 지연)
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => {
    if (!form || !uid) return
    const db = getDb()
    if (!db) return
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => {
      const data: TaxCalcDoc & { updatedAt: unknown } = {
        deduction: toNum(form.deduction),
        credit: toNum(form.credit),
        midPrepaid: toNum(form.midPrepaid),
        vatPrepaid: Object.fromEntries(Object.entries(form.vatPrepaid).map(([k, v]) => [k, toNum(v)])),
        takeHome: {
          mode: form.mode,
          amount: toNum(form.amount),
          fee: toNum(form.fee),
          insurance: toNum(form.insurance),
          expense: toNum(form.monthExpense),
        },
        updatedAt: serverTimestamp(),
      }
      void setDoc(doc(db, `${paths.meta(uid)}/taxCalc`), data).catch(() => undefined)
    }, 800)
    return () => window.clearTimeout(timer.current)
  }, [form, uid])

  const revenue = over.revenue !== undefined ? toNum(over.revenue) : fromLedger.revenue
  const expense = over.expense !== undefined ? toNum(over.expense) : fromLedger.expense
  const withheld = over.prepaid !== undefined ? toNum(over.prepaid) : fromLedger.prepaid
  const income = estimateIncomeTax({
    revenue,
    expense,
    deduction: toNum(f?.deduction ?? ''),
    credit: toNum(f?.credit ?? ''),
    prepaid: withheld + toNum(f?.midPrepaid ?? ''),
  })

  const period = half === 1 ? sum.h1 : sum.h2
  const vatKey = `${year}-${half}`
  const vat = estimateVat({ outputVat: period.vatOut, inputVat: period.vatIn, prepaid: toNum(f?.vatPrepaid[vatKey] ?? '') })
  const vatInfo = vatPeriodOf(`${year}-${half === 1 ? '01' : '07'}`)

  const take = estimateTakeHome({
    mode: f?.mode ?? 'freelancer',
    amount: toNum(f?.amount ?? ''),
    fee: toNum(f?.fee ?? ''),
    insurance: toNum(f?.insurance ?? ''),
    expense: toNum(f?.monthExpense ?? ''),
    deduction: toNum(f?.deduction ?? ''),
    credit: toNum(f?.credit ?? ''),
  })
  const takeRows = take.segments.filter((s) => s.amount > 0)

  const overridden = Object.keys(over).length > 0
  const ledgerLoading = expenses.loading || incomes.loading

  return (
    <>
      <Link to="/more" className={styles.back}>
        <ChevronRightIcon size={18} style={{ transform: 'rotate(180deg)' }} />
        더보기
      </Link>
      <PageHeader
        eyebrow="UI-07 · 세금 계산"
        title="세금 추정 계산"
        description="장부 값으로 세금을 미리 가늠해 봅니다. 모든 결과는 참고용 추정치이며 실제 신고 금액과 다를 수 있습니다."
      />

      <div className={ledgerStyles.yearBar}>
        <h2 className={ledgerStyles.yearTitle} aria-live="polite">
          {year}년 귀속
        </h2>
        <div className={homeStyles.monthNav}>
          <button
            type="button"
            className={homeStyles.monthBtn}
            aria-label="이전 연도"
            onClick={() => {
              setYear((y) => y - 1)
              setOver({})
            }}
          >
            <ChevronRightIcon size={20} style={{ transform: 'rotate(180deg)' }} />
          </button>
          <button
            type="button"
            className={homeStyles.monthBtn}
            aria-label="다음 연도"
            onClick={() => {
              setYear((y) => y + 1)
              setOver({})
            }}
          >
            <ChevronRightIcon size={20} />
          </button>
        </div>
      </div>

      <CardGrid>
        <Card title="종합소득세 예상">
          <p className={styles.formula} style={{ margin: '0 0 12px' }}>
            {year + 1}년 5월 신고분 · 수입·경비·기납부세액은 {year}년 장부에서 불러옵니다.
            {ledgerLoading ? ' (불러오는 중…)' : ''}
          </p>
          <Money
            label="수입금액 (연 매출, 공급가액)"
            value={over.revenue ?? fmt(fromLedger.revenue)}
            onChange={(v) => setOver((o) => ({ ...o, revenue: v }))}
          />
          <Money
            label="필요경비"
            value={over.expense ?? fmt(fromLedger.expense)}
            hint="장부 경비에서 공제받는 부가세를 뺀 금액"
            onChange={(v) => setOver((o) => ({ ...o, expense: v }))}
          />
          {overridden && (
            <Button variant="secondary" block className={styles.ledgerBtn} onClick={() => setOver({})}>
              {year}년 장부 값으로 되돌리기
            </Button>
          )}
          <Money
            label="소득공제 합계"
            value={f?.deduction ?? ''}
            hint="본인 기본공제 150만원 + 국민연금·노란우산 등"
            onChange={(v) => set({ deduction: v })}
          />
          <Money
            label="세액공제 합계"
            value={f?.credit ?? ''}
            hint="연금저축·IRP·표준세액공제 등"
            onChange={(v) => set({ credit: v })}
          />
          <div className={ledgerStyles.formGrid}>
            <Money
              label="원천징수 3.3%"
              value={over.prepaid ?? fmt(fromLedger.prepaid)}
              onChange={(v) => setOver((o) => ({ ...o, prepaid: v }))}
            />
            <Money label="중간예납 등" value={f?.midPrepaid ?? ''} onChange={(v) => set({ midPrepaid: v })} />
          </div>

          <div className={styles.result} aria-live="polite">
            <Kv label="소득금액" sub="수입 − 필요경비" value={won(income.income)} />
            <Kv label="과세표준" sub="소득금액 − 소득공제" value={won(income.taxBase)} />
            <Kv
              label="적용 세율"
              sub={income.taxBase ? `누진공제 ${won(income.progressive)}` : undefined}
              value={income.taxBase ? `${Math.round(income.rate * 100)}%` : '—'}
            />
            <Kv label="산출세액" value={won(income.calculated)} />
            <Kv label="결정세액" sub="산출세액 − 세액공제" value={won(income.determined)} />
            <Kv label="지방소득세 (10%)" value={won(income.localTax)} />
            <Kv label="세금 합계" value={won(income.total)} />
            <Kv label="이미 낸 세금" value={won(withheld + toNum(f?.midPrepaid ?? ''))} />
            {income.effectiveRate !== null && (
              <Kv label="실효세율 (세금 합계 ÷ 수입)" value={`${(income.effectiveRate * 100).toFixed(1)}%`} />
            )}
            <Kv label="월 적립 권장 (세금 합계 ÷ 12)" value={won(income.monthlyReserve)} />
            <div className={styles.resultMain}>
              <span>{income.balance >= 0 ? '추가 납부 예상' : '환급 예상'}</span>
              <b className={income.balance >= 0 ? styles.pay : styles.refund}>{won(Math.abs(income.balance))}</b>
            </div>
          </div>
        </Card>

        <Card title="부가세 예상">
          <div className={styles.seg2} role="tablist" aria-label="과세기간">
            {([1, 2] as const).map((h) => (
              <button
                key={h}
                type="button"
                role="tab"
                aria-selected={half === h}
                className={`${ledgerStyles.tab} ${half === h ? ledgerStyles.tabOn : ''}`}
                onClick={() => setHalf(h)}
              >
                {h}기 ({h === 1 ? '1~6월' : '7~12월'})
              </button>
            ))}
          </div>
          <p className={styles.formula} style={{ margin: '0 0 12px' }}>
            {vatInfo.label} 확정신고 기한 {formatShortDate(vatInfo.due)}{vatInfo.shifted ? ' (휴일로 연장)' : ''} · 장부의 세금계산서 매출과
            부가세 포함 경비로 계산합니다. 3.3% 거래는 부가세가 없어 빠집니다.
          </p>
          <Money
            label="예정고지로 이미 낸 금액"
            value={f?.vatPrepaid[vatKey] ?? ''}
            hint={`${half === 1 ? '4' : '10'}월 예정고지서를 받아 냈다면 입력`}
            onChange={(v) => set({ vatPrepaid: { ...(f?.vatPrepaid ?? {}), [vatKey]: v } })}
          />
          <div className={styles.result} aria-live="polite">
            <Kv label="매출세액 (받은 부가세)" value={won(vat.outputVat)} />
            <Kv label="매입세액 (경비에 포함된 부가세)" value={vat.inputVat ? `−${won(vat.inputVat)}` : won(0)} />
            {vat.prepaid > 0 && <Kv label="예정고지 납부액" value={`−${won(vat.prepaid)}`} />}
            <div className={styles.resultMain}>
              <span>{vat.balance >= 0 ? '납부 예상' : '환급 예상'}</span>
              <b className={vat.balance >= 0 ? styles.pay : styles.refund}>{won(Math.abs(vat.balance))}</b>
            </div>
          </div>
        </Card>

        <Card title="월 실수령 계산">
          <div className={styles.seg2} role="tablist" aria-label="사업 형태">
            {(
              [
                ['freelancer', '프리랜서 (3.3%)'],
                ['business', '개인사업자'],
              ] as [TakeHomeMode, string][]
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={f?.mode === k}
                className={`${ledgerStyles.tab} ${f?.mode === k ? ledgerStyles.tabOn : ''}`}
                onClick={() => set({ mode: k })}
              >
                {label}
              </button>
            ))}
          </div>
          <Money
            label={f?.mode === 'business' ? '월 공급가액 (부가세 별도)' : '월 지급총액 (계약 금액)'}
            value={f?.amount ?? ''}
            onChange={(v) => set({ amount: v })}
          />
          <Money label="업체 수수료·기타 공제 (월)" value={f?.fee ?? ''} onChange={(v) => set({ fee: v })} />
          {f?.mode === 'business' && (
            <div className={ledgerStyles.formGrid}>
              <Money label="국민연금·건강보험 (월)" value={f.insurance} onChange={(v) => set({ insurance: v })} />
              <Money label="사업 경비 (월)" value={f.monthExpense} onChange={(v) => set({ monthExpense: v })} />
            </div>
          )}

          <div className={styles.result} aria-live="polite">
            <Kv label={`업체가 지급하는 총액${f?.mode === 'business' ? ' (부가세 포함)' : ''}`} value={won(take.gross)} />
            {take.gross > 0 && (
              <div className={styles.stack} aria-hidden="true">
                {takeRows.map((s) => (
                  <i key={s.key} style={{ width: `${(s.amount / take.gross) * 100}%`, background: SEGMENT_COLOR[s.key] }} />
                ))}
                {take.net > 0 && (
                  <i style={{ width: `${(take.net / take.gross) * 100}%`, background: SEGMENT_COLOR.net }} />
                )}
              </div>
            )}
            {takeRows.map((s) => (
              <Kv
                key={s.key}
                label={`${s.who} · ${s.label}`}
                sub={s.hint}
                dot={SEGMENT_COLOR[s.key]}
                value={`−${won(s.amount)}`}
              />
            ))}
            <div className={styles.resultMain}>
              <span>
                <i className={styles.dot} style={{ background: SEGMENT_COLOR.net }} aria-hidden="true" />
                최종 수령액
              </span>
              <b className={take.net >= 0 ? styles.refund : styles.pay}>{won(take.net)}</b>
            </div>
          </div>
          <p className={styles.formula}>{take.note}</p>
        </Card>
      </CardGrid>

      <p className={ledgerStyles.note} style={{ marginTop: 16 }}>
        세율: 소득세법 기본세율 6~45% (8구간), 지방소득세 10% · 확인일 {TAX_RATE_CHECKED_AT} · 산식 v{TAX_FORMULA_VERSION}.
        업종별 경비율·간이과세·감면·가산세·공제 요건은 반영하지 않습니다. 실제 신고는 홈택스나 세무 전문가와 확인해 주세요.
      </p>
    </>
  )
}
