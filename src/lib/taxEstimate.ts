/**
 * 세금 추정 계산 (FR-008) — 모두 참고용 추정치입니다.
 * 업종별 경비율, 간이과세, 감면, 가산세, 공제 요건 판단은 반영하지 않습니다.
 * API 설계서 7: 산식 버전과 기준일을 결과에 함께 표시해 재현성을 확보합니다.
 */
import type { PeriodSum } from './ledger'
import { shiftToBusinessDay } from './taxCalendar'

export const TAX_FORMULA_VERSION = '2026.1'
/** 세율표 확인 기준일 (소득세법 제55조 기본세율, 2023년 귀속분부터 적용) */
export const TAX_RATE_CHECKED_AT = '2026-12-04'

/** [과세표준 상한, 세율, 누진공제] */
export const INCOME_TAX_BRACKETS: readonly [number, number, number][] = [
  [14_000_000, 0.06, 0],
  [50_000_000, 0.15, 1_260_000],
  [88_000_000, 0.24, 5_760_000],
  [150_000_000, 0.35, 15_440_000],
  [300_000_000, 0.38, 19_940_000],
  [500_000_000, 0.4, 25_940_000],
  [1_000_000_000, 0.42, 35_940_000],
  [Infinity, 0.45, 65_940_000],
]

/** 본인 기본공제(인적공제) 1인 150만원 — 입력 기본값 */
export const BASIC_PERSONAL_DEDUCTION = 1_500_000

const nn = (n: number | undefined) => Math.max(0, Math.round(Number(n) || 0))

export type IncomeTaxInput = {
  /** 수입금액(연 매출, 공급가액) */
  revenue: number
  /** 필요경비 */
  expense: number
  /** 소득공제 합계 (인적공제·국민연금·노란우산 등) */
  deduction: number
  /** 세액공제 합계 (연금계좌·표준세액공제 등) */
  credit: number
  /** 기납부세액 (3.3% 원천징수 + 중간예납 등, 지방소득세 포함 금액) */
  prepaid: number
}

export type IncomeTaxResult = {
  income: number
  taxBase: number
  rate: number
  progressive: number
  calculated: number
  determined: number
  localTax: number
  total: number
  /** 양수 = 추가 납부, 음수 = 환급 */
  balance: number
  effectiveRate: number | null
  monthlyReserve: number
}

export function bracketFor(taxBase: number) {
  return INCOME_TAX_BRACKETS.find(([limit]) => taxBase <= limit) ?? INCOME_TAX_BRACKETS[INCOME_TAX_BRACKETS.length - 1]
}

/** 종합소득세 + 지방소득세(결정세액의 10%) 참고 계산 */
export function estimateIncomeTax(input: IncomeTaxInput): IncomeTaxResult {
  const income = Math.max(0, nn(input.revenue) - nn(input.expense))
  const taxBase = Math.max(0, income - nn(input.deduction))
  const [, rate, progressive] = bracketFor(taxBase)
  const calculated = Math.max(0, Math.floor(taxBase * rate - progressive))
  const determined = Math.max(0, calculated - nn(input.credit))
  const localTax = Math.floor(determined * 0.1)
  const total = determined + localTax
  return {
    income,
    taxBase,
    rate: taxBase > 0 ? rate : 0,
    progressive,
    calculated,
    determined,
    localTax,
    total,
    balance: total - nn(input.prepaid),
    effectiveRate: nn(input.revenue) > 0 ? total / nn(input.revenue) : null,
    monthlyReserve: Math.round(total / 12),
  }
}

/** 장부 연간 집계 → 종소세 입력값 (경비는 부가세 공제분을 뺀 금액) */
export function incomeTaxFromLedger(total: PeriodSum) {
  return {
    revenue: total.sales,
    expense: Math.max(0, total.expense - total.vatIn),
    prepaid: total.withholding,
  }
}

export type VatInput = {
  /** 매출세액 (받은 부가세) */
  outputVat: number
  /** 매입세액 (경비에 포함된 부가세) */
  inputVat: number
  /** 예정고지 등으로 이미 낸 세액 */
  prepaid: number
}

export type VatResult = { outputVat: number; inputVat: number; prepaid: number; balance: number }

/** 부가세 납부(환급) 예상 = 매출세액 − 매입세액 − 예정고지 납부액 */
export function estimateVat(input: VatInput): VatResult {
  const outputVat = nn(input.outputVat)
  const inputVat = nn(input.inputVat)
  const prepaid = nn(input.prepaid)
  return { outputVat, inputVat, prepaid, balance: outputVat - inputVat - prepaid }
}

/** 장부 반기 집계 → 부가세 예상 (참고, 예정고지 제외) */
export const vatFromPeriod = (p: PeriodSum) => estimateVat({ outputVat: p.vatOut, inputVat: p.vatIn, prepaid: 0 })

/** 월이 속한 과세기간: 1기 1~6월 / 2기 7~12월 */
export function vatPeriodOf(ym: string) {
  const year = Number(ym.slice(0, 4))
  const half: 1 | 2 = Number(ym.slice(5, 7)) <= 6 ? 1 : 2
  const base = half === 1 ? `${year}-07-25` : `${year + 1}-01-25`
  return { year, half, label: `${year}년 ${half}기`, due: shiftToBusinessDay(base), shifted: shiftToBusinessDay(base) !== base }
}

/* ---------- 월 실수령 ---------- */

export type TakeHomeMode = 'freelancer' | 'business'

export type TakeHomeInput = {
  mode: TakeHomeMode
  /** 프리랜서: 월 지급총액 / 개인사업자: 월 공급가액(부가세 별도) */
  amount: number
  /** 업체 수수료·보험 등 기타 공제 (월) */
  fee: number
  /** 국민연금·건강보험 (월, 개인사업자) */
  insurance: number
  /** 월 사업 경비 (개인사업자) */
  expense: number
  /** 종소세 계산용 소득공제·세액공제 (연) */
  deduction: number
  credit: number
}

export type TakeHomeSegment = { key: string; who: string; label: string; hint: string; amount: number }

export type TakeHomeResult = { gross: number; segments: TakeHomeSegment[]; net: number; note: string }

const floor10 = (n: number) => Math.floor(n / 10) * 10

export function estimateTakeHome(i: TakeHomeInput): TakeHomeResult {
  const amount = nn(i.amount)
  const fee = nn(i.fee)
  let gross: number
  let segments: TakeHomeSegment[]
  let note: string
  if (i.mode === 'freelancer') {
    const incomeTax = floor10(amount * 0.03)
    const localTax = floor10(incomeTax * 0.1)
    gross = amount
    segments = [
      { key: 'fee', who: '업체', label: '수수료·보험 등 기타 공제', hint: '계약에 따라 업체가 떼는 금액', amount: fee },
      {
        key: 'withholding',
        who: '나라',
        label: '소득세 3% + 지방소득세 0.3%',
        hint: '미리 낸 세금 · 5월 종합소득세 신고 때 정산',
        amount: incomeTax + localTax,
      },
    ]
    note = '3.3%는 미리 떼는 세금이라 5월 신고 결과에 따라 추가 납부하거나 환급받습니다.'
  } else {
    const vat = Math.floor(amount * 0.1)
    const exp = nn(i.expense)
    const yearly = estimateIncomeTax({
      revenue: amount * 12,
      expense: exp * 12,
      deduction: i.deduction,
      credit: i.credit,
      prepaid: 0,
    })
    gross = amount + vat
    segments = [
      { key: 'fee', who: '업체', label: '수수료·기타 공제', hint: '계약에 따라 업체가 떼는 금액', amount: fee },
      { key: 'vat', who: '나라', label: '부가세 (대신 받아 둔 돈)', hint: '1월·7월 신고 때 납부', amount: vat },
      {
        key: 'incomeTax',
        who: '나라',
        label: '종합소득세 + 지방소득세 (월 환산)',
        hint: '같은 금액이 12달 이어진다고 가정 · 5월 신고',
        amount: yearly.monthlyReserve,
      },
      { key: 'insurance', who: '공단', label: '국민연금 + 건강보험', hint: '직접 입력한 금액', amount: nn(i.insurance) },
      { key: 'expense', who: '나', label: '사업 경비', hint: '내가 쓰는 비용', amount: exp },
    ]
    note = '경비에 포함된 부가세 공제(매입세액)는 반영하지 않았습니다. 소득공제·세액공제는 종합소득세 칸의 값을 씁니다.'
  }
  const net = gross - segments.reduce((s, x) => s + x.amount, 0)
  return { gross, segments, net, note }
}
