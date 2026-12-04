/** 날짜 유틸 — 모든 계산은 사용자 기기의 현지 날짜(한국 사용 기준) 자정 기준 */

export type YM = string // 'YYYY-MM'
export type YMD = string // 'YYYY-MM-DD'

const pad = (n: number) => String(n).padStart(2, '0')

export const toYMD = (d: Date): YMD => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

export const toYM = (d: Date): YM => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`

export function parseYMD(s: YMD): Date {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function addMonths(ym: YM, delta: number): YM {
  const [y, m] = ym.split('-').map(Number)
  return toYM(new Date(y, m - 1 + delta, 1))
}

export function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate())
}

/** 오늘(자정)부터 대상일까지 남은 일수. 오늘이면 0, 지났으면 음수 */
export function daysUntil(target: YMD, today: Date = new Date()): number {
  const ms = parseYMD(target).getTime() - startOfDay(today).getTime()
  return Math.round(ms / 86_400_000)
}

export const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'] as const

export function formatYM(ym: YM): string {
  const [y, m] = ym.split('-').map(Number)
  return `${y}년 ${m}월`
}

/** '12.05 (금)' 형식 */
export function formatShortDate(ymd: YMD): string {
  const d = parseYMD(ymd)
  return `${pad(d.getMonth() + 1)}.${pad(d.getDate())} (${WEEKDAYS[d.getDay()]})`
}

/** '12월 4일 금요일' 형식 */
export function formatLongToday(d: Date = new Date()): string {
  return `${d.getMonth() + 1}월 ${d.getDate()}일 ${WEEKDAYS[d.getDay()]}요일`
}

export function formatDday(days: number): string {
  if (days === 0) return 'D-day'
  return days > 0 ? `D-${days}` : `D+${-days}`
}
