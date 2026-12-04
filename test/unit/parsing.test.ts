import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parseAmount, parseDate, detectColumns, extractTxns, vatFromTaxType, merchantKey } from '../../src/lib/cardImport/parse'
import { readXlsBiff, XlsReadError } from '../../src/lib/cardImport/xlsBiff'
import { parseCsv } from '../../src/lib/cardImport/readFile'
import { ruleCategory } from '../../src/lib/cardImport/categorize'
import { paymentDueDate } from '../../src/lib/paymentTerms'
import { isValidBusinessNo } from '../../src/lib/clients'
import { extractMail, maskSensitive, findSensitive } from '../../src/lib/mailExtract'
import { sameWord } from '../../src/lib/confirmWord'

const fixture = (f: string) => {
  const b = readFileSync(new URL(`../fixtures/${f}`, import.meta.url))
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer
}

describe('카드 내역 값 파싱', () => {
  it('금액: 숫자처럼 생긴 값만', () => {
    expect(parseAmount('1,234원')).toBe(1234)
    expect(parseAmount('₩12,000')).toBe(12000)
    expect(parseAmount('(3,000)')).toBe(-3000)
    expect(parseAmount('-500')).toBe(-500)
    expect(parseAmount('서울시 강남구 123')).toBeNull()
    expect(parseAmount('합계')).toBeNull()
  })
  it('날짜: 여러 형식', () => {
    expect(parseDate('2026.08.03')).toBe('2026-08-03')
    expect(parseDate('2026-08-03 14:22')).toBe('2026-08-03')
    expect(parseDate('20260803')).toBe('2026-08-03')
  })
  it('과세유형 → 부가세 포함 여부', () => {
    expect(vatFromTaxType('일반과세자')).toBe(true)
    expect(vatFromTaxType('간이과세자')).toBe(false)
    expect(vatFromTaxType('면세')).toBe(false)
    expect(vatFromTaxType('')).toBeNull()
  })
  it('가맹점 키 정규화', () => {
    expect(merchantKey('(주)쿠팡')).toBe(merchantKey('쿠팡'))
  })
  it('규칙 분류: 예외 우선', () => {
    expect(ruleCategory('패스트파이브 공유오피스')).toBe('rent')
    expect(ruleCategory('GITHUB.COM')).toBe('software')
  })
})

describe('옛 .xls (BIFF8) 직접 읽기', () => {
  it('KB 형식 카드 파일: 머리글 인식 + 거래 추출', () => {
    const t = readXlsBiff(fixture('card_kb_style.xls'))
    const map = detectColumns(t)
    expect(map).not.toBeNull()
    expect(map!.kind).toBe('card')
    const txns = extractTxns(t, map!)
    expect(txns.length).toBeGreaterThan(0)
    expect(txns.every((x) => /^\d{4}-\d{2}-\d{2}$/.test(x.date))).toBe(true)
  })
  it('통장 파일: 출금 열 인식', () => {
    const t = readXlsBiff(fixture('bank_style.xls'))
    const map = detectColumns(t)
    expect(map?.kind).toBe('bank')
  })
  it('손상·암호 파일은 XlsReadError', () => {
    expect(() => readXlsBiff(fixture('legacy_binary.xls'))).toThrow(XlsReadError)
  })
  it('CSV 따옴표·쉼표', () => {
    expect(parseCsv('a,"b,c",d\n1,2,3')).toEqual([
      ['a', 'b,c', 'd'],
      ['1', '2', '3'],
    ])
  })
})

describe('기타 규칙', () => {
  it('지급 조건 → 입금 예정일', () => {
    expect(paymentDueDate('익월 말일', '2026-01')).toBe('2026-02-28')
    expect(paymentDueDate('익월 31일', '2026-01')).toBe('2026-02-28')
    expect(paymentDueDate('당월 25일', '2026-12')).toBe('2026-12-25')
    expect(paymentDueDate('익익월 10일', '2026-11')).toBe('2027-01-10')
    expect(paymentDueDate('검수 후 30일', '2026-01')).toBeNull()
  })
  it('사업자번호 검증', () => {
    expect(isValidBusinessNo('220-81-62517')).toBe(true)
    expect(isValidBusinessNo('220-81-62518')).toBe(false)
  })
  it('확인 입력: 공백·정규화 무시', () => {
    expect(sameWord(' 탈퇴 ', '탈퇴')).toBe(true)
    expect(sameWord('탈퇴'.normalize('NFD'), '탈퇴')).toBe(true)
    expect(sameWord('탈', '탈퇴')).toBe(false)
  })
})

describe('메일 정리 (규칙)', () => {
  const today = new Date(2026, 11, 4)
  it('제목·마감·서류 추출', () => {
    const r = extractMail('제목: 12월 산출물 검수 요청\n\n아래 자료를 12/10(목)까지 회신 부탁드립니다.\n- 검수 결과서\n- 테스트 결과 보고서', today)
    expect(r.title).toBe('12월 산출물 검수 요청')
    expect(r.due).toBe('2026-12-10')
    expect(r.docs).toEqual(['검수 결과서', '테스트 결과 보고서'])
  })
  it('다음 주 금요일', () => {
    expect(extractMail('다음 주 금요일까지 세금계산서 발행 부탁드립니다.', today).due).toBe('2026-12-11')
  })
  it('민감정보 감지·가림', () => {
    const s = '연락처 010-1234-5678, 계좌 110-123-456789'
    expect(findSensitive(s)).toEqual(['전화번호', '계좌번호'])
    expect(maskSensitive(s)).not.toMatch(/\d{4}-\d{4}/)
  })
})
