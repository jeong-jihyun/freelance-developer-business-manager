/**
 * 세무 일정 (개인사업자·프리랜서 참고용)
 *
 * 기준 (2026-12-04 웹 확인):
 * - 부가가치세 확정신고·납부: 개인 일반과세자 1기(1~6월) 7월 25일, 2기(7~12월) 다음 해 1월 25일
 * - 부가가치세 예정고지 납부: 개인사업자 4월 25일, 10월 25일 (고지서를 받은 경우)
 * - 종합소득세 신고·납부: 5월 31일 (성실신고확인대상자 6월 30일)
 * - 종합소득세 중간예납: 11월 30일 (고지서를 받은 경우)
 * - 세금계산서 월합계 발급: 공급월의 다음 달 10일
 * - 기한이 토·일요일·공휴일이면 다음 영업일로 연장 (국세기본법 제5조)
 *
 * 공휴일 목록은 앱에 내장된 참고값입니다. 매년 갱신이 필요하며 실제 기한은 국세청 공지로 확인해야 합니다.
 */
import { parseYMD, toYMD, type YMD } from './dates'

/** 대한민국 공휴일(대체공휴일 포함) — 기한 연장 계산용 참고 목록 */
const HOLIDAYS = new Set<YMD>([
  // 2026
  '2026-01-01', '2026-02-16', '2026-02-17', '2026-02-18', '2026-03-02', '2026-05-05', '2026-05-25',
  '2026-06-03', '2026-08-17', '2026-09-24', '2026-09-25', '2026-09-26', '2026-10-05', '2026-10-09',
  '2026-12-25',
  // 2027
  '2027-01-01', '2027-02-08', '2027-02-09', '2027-03-01', '2027-05-05', '2027-05-13', '2027-08-16',
  '2027-09-14', '2027-09-15', '2027-09-16', '2027-10-04', '2027-10-11', '2027-12-27',
])

export function isBusinessDay(d: Date): boolean {
  const day = d.getDay()
  return day !== 0 && day !== 6 && !HOLIDAYS.has(toYMD(d))
}

/** 기한이 주말·공휴일이면 다음 영업일로 */
export function shiftToBusinessDay(ymd: YMD): YMD {
  const d = parseYMD(ymd)
  while (!isBusinessDay(d)) d.setDate(d.getDate() + 1)
  return toYMD(d)
}

export type TaxEventKind = 'vat' | 'income' | 'invoice' | 'reminder'

export type TaxEvent = {
  id: string
  /** 실제 기한(영업일 보정 후) */
  date: YMD
  /** 법정 기준일(보정 전) */
  baseDate: YMD
  title: string
  detail: string
  kind: TaxEventKind
}

const pad = (n: number) => String(n).padStart(2, '0')

function make(year: number, month: number, day: number, e: Omit<TaxEvent, 'date' | 'baseDate'>): TaxEvent {
  const baseDate = `${year}-${pad(month)}-${pad(day)}`
  return { ...e, baseDate, date: shiftToBusinessDay(baseDate) }
}

/** 해당 연도의 연간 세무 일정 */
export function getAnnualTaxEvents(year: number): TaxEvent[] {
  return [
    make(year, 1, 25, {
      id: `${year}-vat2`,
      title: '부가세 2기 확정신고·납부',
      detail: `${year - 1}년 7~12월분 · 일반과세자`,
      kind: 'vat',
    }),
    make(year, 4, 25, {
      id: `${year}-vat1-pre`,
      title: '부가세 1기 예정고지 납부',
      detail: '고지서를 받은 경우 · 직전 기간 세액의 50%',
      kind: 'vat',
    }),
    make(year, 5, 31, {
      id: `${year}-income`,
      title: '종합소득세 신고·납부',
      detail: `${year - 1}년 귀속 · 성실신고확인대상자는 6월 30일`,
      kind: 'income',
    }),
    make(year, 7, 25, {
      id: `${year}-vat1`,
      title: '부가세 1기 확정신고·납부',
      detail: `${year}년 1~6월분 · 일반과세자`,
      kind: 'vat',
    }),
    make(year, 10, 25, {
      id: `${year}-vat2-pre`,
      title: '부가세 2기 예정고지 납부',
      detail: '고지서를 받은 경우 · 직전 기간 세액의 50%',
      kind: 'vat',
    }),
    make(year, 11, 30, {
      id: `${year}-income-mid`,
      title: '종합소득세 중간예납',
      detail: '고지서를 받은 경우 · 전년 세액의 50%',
      kind: 'income',
    }),
    make(year, 12, 31, {
      id: `${year}-yearend`,
      title: '연간 경비 마감',
      detail: '올해 처리할 경비 증빙을 연내 정리',
      kind: 'reminder',
    }),
  ]
}

/** 매월 세금계산서(월합계) 발급 기한: 해당 월 10일(전월 공급분) */
export function getMonthlyInvoiceEvent(year: number, month: number): TaxEvent {
  const prev = month === 1 ? 12 : month - 1
  return make(year, month, 10, {
    id: `${year}-${pad(month)}-invoice`,
    title: '세금계산서 발급 기한',
    detail: `${prev}월 공급분 월합계 발급 · 지연 시 가산세`,
    kind: 'invoice',
  })
}

/** from(포함) ~ from+days 사이의 일정, 날짜순 */
export function getUpcomingTaxEvents(from: Date, days: number): TaxEvent[] {
  const start = toYMD(from)
  const endDate = new Date(from.getFullYear(), from.getMonth(), from.getDate() + days)
  const end = toYMD(endDate)
  const events: TaxEvent[] = []
  for (let y = from.getFullYear(); y <= endDate.getFullYear(); y++) {
    events.push(...getAnnualTaxEvents(y))
    for (let m = 1; m <= 12; m++) events.push(getMonthlyInvoiceEvent(y, m))
  }
  return events.filter((e) => e.date >= start && e.date <= end).sort((a, b) => a.date.localeCompare(b.date))
}
