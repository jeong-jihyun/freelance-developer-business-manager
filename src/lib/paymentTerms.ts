/**
 * 지급 조건 → 입금 예정일 계산
 * 지원 형식: "당월|익월|익익월" + "말일" 또는 "N일" (예: 익월 말일, 익월 10일, 당월 25일)
 * 기준일이 따로 필요한 조건(예: 검수 후 30일)이나 자유 문구는 계산하지 않습니다(null).
 * 은행 휴일에 따른 지급일 변경은 거래처마다 달라 반영하지 않습니다.
 */
import type { YM, YMD } from './dates'

const OFFSET: Record<string, number> = { 당월: 0, 익월: 1, 익익월: 2 }
const pad = (n: number) => String(n).padStart(2, '0')

export function paymentDueDate(terms: string | undefined, supplyYm: YM): YMD | null {
  if (!terms) return null
  const m = terms.replace(/\s+/g, '').match(/^(당월|익익월|익월)(말일|(\d{1,2})일)/)
  if (!m) return null
  const [y, mo] = supplyYm.split('-').map(Number)
  const first = new Date(y, mo - 1 + OFFSET[m[1]], 1)
  const lastDay = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()
  const day = m[2] === '말일' ? lastDay : Math.min(Number(m[3]), lastDay)
  if (day < 1) return null
  return `${first.getFullYear()}-${pad(first.getMonth() + 1)}-${pad(day)}`
}

export const canComputeDue = (terms: string | undefined) => paymentDueDate(terms, '2026-01') !== null
