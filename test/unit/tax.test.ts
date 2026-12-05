import { describe, expect, it } from 'vitest'
import { calcBilling } from '../../src/lib/billing'
import { expenseVat, incomeVat } from '../../src/lib/ledger'
import { estimateIncomeTax, estimateTakeHome, estimateVat, vatPeriodOf } from '../../src/lib/taxEstimate'

describe('청구 계산 (세금계산서 / 3.3%)', () => {
  it('부가세 10% 원 미만 절사', () => {
    expect(calcBilling(5_000_000, 'invoice')).toMatchObject({ vat: 500_000, total: 5_500_000 })
    expect(calcBilling(1_234_567, 'invoice')).toMatchObject({ vat: 123_456, total: 1_358_023 })
  })
  it('3.3%: 소득세 3%·지방세 10% 각각 10원 미만 절사', () => {
    expect(calcBilling(8_500_000, 'withholding')).toMatchObject({ incomeTax: 255_000, localTax: 25_500, net: 8_219_500 })
    expect(calcBilling(1_234_567, 'withholding')).toMatchObject({ incomeTax: 37_030, localTax: 3_700, net: 1_193_837 })
  })
  it('경비 부가세 포함분 = 합계 − round(합계/1.1)', () => {
    expect(expenseVat({ amount: 110_000, vatIncluded: true })).toBe(10_000)
    expect(expenseVat({ amount: 12_345, vatIncluded: true })).toBe(1_122)
    expect(expenseVat({ amount: 12_345, vatIncluded: false })).toBe(0)
    expect(incomeVat({ amount: 1_000_005, vatCharged: true })).toBe(100_000)
  })
})

describe('종합소득세 추정', () => {
  it('6% 구간', () => {
    const r = estimateIncomeTax({ revenue: 10_000_000, expense: 0, deduction: 0, credit: 0, prepaid: 330_000 })
    expect(r).toMatchObject({ calculated: 600_000, localTax: 60_000, total: 660_000, balance: 330_000 })
  })
  it('15% 구간 + 공제·기납부', () => {
    const r = estimateIncomeTax({ revenue: 60_000_000, expense: 10_000_000, deduction: 1_500_000, credit: 70_000, prepaid: 1_980_000 })
    expect(r).toMatchObject({ taxBase: 48_500_000, rate: 0.15, determined: 5_945_000, total: 6_539_500, balance: 4_559_500 })
  })
  it('구간 경계 (8,800만 원 = 24%)', () => {
    expect(estimateIncomeTax({ revenue: 88_000_000, expense: 0, deduction: 0, credit: 0, prepaid: 0 }).calculated).toBe(15_360_000)
  })
  it('소득이 공제보다 작으면 0', () => {
    expect(estimateIncomeTax({ revenue: 1_000_000, expense: 2_000_000, deduction: 1_500_000, credit: 0, prepaid: 0 }).total).toBe(0)
  })
})

describe('부가세·실수령', () => {
  it('부가세 = 매출세액 − 매입세액 − 예정고지', () => {
    expect(estimateVat({ outputVat: 3_000_000, inputVat: 500_000, prepaid: 1_000_000 }).balance).toBe(1_500_000)
  })
  it('과세기간과 신고 기한(휴일이면 연장)', () => {
    expect(vatPeriodOf('2026-03')).toMatchObject({ half: 1, label: '2026년 1기' })
    expect(vatPeriodOf('2026-12')).toMatchObject({ half: 2, label: '2026년 2기' })
    expect(vatPeriodOf('2026-03').due).toBe('2026-07-27') // 2026-07-25 토요일 → 월요일
  })
  it('프리랜서 실수령 = 총액 − 3.3% − 기타 공제', () => {
    expect(estimateTakeHome({ mode: 'freelancer', amount: 5_000_000, fee: 0, insurance: 0, expense: 0, deduction: 0, credit: 0 }).net).toBe(4_835_000)
  })
  it('개인사업자 실수령: 부가세·종소세 월 환산 차감', () => {
    const r = estimateTakeHome({ mode: 'business', amount: 5_000_000, fee: 100_000, insurance: 300_000, expense: 500_000, deduction: 1_500_000, credit: 70_000 })
    expect(r.gross).toBe(5_500_000)
    expect(r.net).toBe(3_479_417)
  })
})
