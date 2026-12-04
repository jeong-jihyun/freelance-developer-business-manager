/**
 * 카드 내역 표 해석: 머리글 행·열 자동 인식 → 거래 목록
 * 국내 카드사 내보내기에서 흔한 머리글(이용일자, 가맹점명, 이용금액, 취소여부 등)을 기준으로 찾고,
 * 못 찾으면 내용(날짜처럼 보이는 열, 숫자 열)으로 추정합니다. 사용자가 화면에서 고칠 수 있습니다.
 */
import type { Cell, Table } from './readFile'

export type ColumnMap = {
  headerRow: number
  date: number
  merchant: number
  amount: number
  /** 취소·상태 열 (없으면 -1) */
  status: number
  /** 해외 이용금액(외화) 열 (없으면 -1) — 원화 금액이 0인 해외 결제 안내용 */
  foreign?: number
  /** 파일 종류: 카드 이용 내역 / 통장 입출금 내역(출금만 가져옴) */
  kind?: 'card' | 'bank'
  /** 가맹점 과세유형 열 (부가세용 카드 내역) */
  taxType?: number
  /** 가맹점 사업자번호 열 */
  bizNo?: number
  /** 통장: 적요 열 */
  memo?: number
}

export type Txn = {
  /** 원본 행 번호(0부터) */
  row: number
  date: string | null
  merchant: string
  /** 원화 금액(원). 음수면 환불·취소 */
  amount: number | null
  canceled: boolean
  /** 해외 결제 외화 금액 (원화 금액이 없을 때) */
  foreign?: number
  /** 가맹점 과세유형 원문 (일반과세자/간이과세자/면세사업자 등) */
  taxType?: string
  bizNo?: string
  /** 통장 적요 (스마트출금, 지로출금 등) */
  memo?: string
  /** 해석 실패 사유 */
  problem?: string
}

const HEADERS = {
  date: ['이용일자', '이용일', '거래일자', '거래일', '승인일자', '승인일', '사용일자', '사용일', '매출일자', '결제일자', '일자', '날짜', 'date'],
  merchant: ['가맹점명', '이용가맹점', '가맹점', '이용하신곳', '이용처', '사용처', '상호명', '상호', '거래처', '적요', '내용', '가맹점정보', 'merchant', 'description'],
  amount: ['원화금액', '이용금액', '승인금액', '결제금액', '사용금액', '거래금액', '매출금액', '청구금액', '금액', 'amount'],
  status: ['취소여부', '취소구분', '승인구분', '거래구분', '매출구분', '상태', '구분', '취소'],
}

const norm = (v: Cell) => String(v ?? '').replace(/\s+/g, '').replace(/\(.*?\)/g, '').toLowerCase()

/** 머리글 셀과 후보 단어의 일치 점수 (정확히 같으면 높게) */
function score(cell: Cell, words: string[]): number {
  const c = norm(cell)
  if (!c) return 0
  let best = 0
  words.forEach((w, i) => {
    const s = c === w ? 100 - i : c.includes(w) ? 50 - i : 0
    if (s > best) best = s
  })
  return best
}

const pad = (n: number) => String(n).padStart(2, '0')

/** 엑셀 날짜 일련번호(1900 체계) */
function fromSerial(n: number): string | null {
  if (n < 20000 || n > 80000) return null
  const d = new Date(Date.UTC(1899, 11, 30) + Math.round(n) * 86_400_000)
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
}

export function parseDate(v: Cell, fallbackYear = new Date().getFullYear()): string | null {
  if (v == null || v === '') return null
  if (v instanceof Date) {
    // ExcelJS 는 날짜를 UTC 자정으로 줌
    return `${v.getUTCFullYear()}-${pad(v.getUTCMonth() + 1)}-${pad(v.getUTCDate())}`
  }
  if (typeof v === 'number') return fromSerial(v)
  const s = String(v).trim()
  let m = s.match(/^(\d{4})[.\-/년\s]+(\d{1,2})[.\-/월\s]+(\d{1,2})/)
  if (m) return valid(+m[1], +m[2], +m[3])
  m = s.match(/^(\d{4})(\d{2})(\d{2})(\D|$)/)
  if (m) return valid(+m[1], +m[2], +m[3])
  m = s.match(/^(\d{2})[.\-/](\d{1,2})[.\-/](\d{1,2})(\D|$)/)
  if (m) return valid(2000 + +m[1], +m[2], +m[3])
  m = s.match(/^(\d{1,2})[.\-/월]\s*(\d{1,2})일?(\D|$)/)
  if (m) return valid(fallbackYear, +m[1], +m[2])
  if (/^\d{5}(\.\d+)?$/.test(s)) return fromSerial(Number(s))
  return null
}

function valid(y: number, m: number, d: number): string | null {
  const dt = new Date(y, m - 1, d)
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null
  return `${y}-${pad(m)}-${pad(d)}`
}

/** '1,234원', '₩1,234', '(1,234)', '-1,234', 'KRW 1234' → 숫자 */
export function parseAmount(v: Cell): number | null {
  if (v == null || v === '') return null
  if (typeof v === 'number') return Number.isFinite(v) ? Math.round(v) : null
  const s = String(v).trim()
  // 숫자처럼 생긴 값만 금액으로 인정 (주소의 번지 숫자 등 오인 방지)
  if (!/^[(\-−+]?\s*(₩|KRW|\\)?\s*[\d,]+(\.\d+)?\s*(원|KRW)?\s*\)?$/i.test(s)) return null
  const neg = /^\(.*\)$/.test(s) || /^-/.test(s) || /^−/.test(s)
  const digits = s.replace(/[^\d.]/g, '')
  if (!digits || digits === '.') return null
  const n = Math.round(Number(digits))
  if (!Number.isFinite(n)) return null
  return neg ? -n : n
}

/** 외화 금액(소수 허용) */
function parseAmountDecimal(v: Cell): number | null {
  if (v == null || v === '') return null
  const n = typeof v === 'number' ? v : Number(String(v).replace(/[^\d.]/g, ''))
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null
}

const isCanceledText = (v: Cell) => /취소|환불|반품|cancel/i.test(String(v ?? ''))

/** 머리글·열 자동 인식 */
export function detectColumns(t: Table): ColumnMap | null {
  let best: { row: number; total: number; map: ColumnMap } | null = null
  const limit = Math.min(t.length, 40)
  for (let r = 0; r < limit; r++) {
    const row = t[r]
    const pick = (words: string[], exclude: number[] = []) => {
      let col = -1
      let s = 0
      row.forEach((cell, i) => {
        if (exclude.includes(i)) return
        const x = score(cell, words)
        // 해외 결제 외화 열(USD 등)보다 원화 열 우선
        const penalty = /usd|외화|현지|해외/i.test(String(cell ?? '')) ? 30 : 0
        if (x - penalty > s) {
          s = x - penalty
          col = i
        }
      })
      return { col, s }
    }
    const d = pick(HEADERS.date)
    const a = pick(HEADERS.amount, [d.col])
    const m = pick(HEADERS.merchant, [d.col, a.col])
    const st = pick(HEADERS.status, [d.col, a.col, m.col])
    if (d.col < 0 || a.col < 0 || m.col < 0) continue
    const total = d.s + a.s + m.s
    const fx = row.findIndex((cell, i) => i !== a.col && /해외|외화|usd|\$/i.test(String(cell ?? '')) && /금액|amount/i.test(String(cell ?? '')))
    const find = (re: RegExp) => row.findIndex((cell) => re.test(norm(cell)))
    const out = find(/^출금(액|금액)?$|^찾으신금액$/)
    const inn = find(/^입금(액|금액)?$|^맡기신금액$/)
    const isBank = out >= 0 && inn >= 0
    const map: ColumnMap = isBank
      ? {
          headerRow: r,
          kind: 'bank',
          date: d.col,
          amount: out,
          merchant: (() => {
            const who = find(/보낸분|받는분|거래처|상대|의뢰인|수취인/)
            return who >= 0 ? who : m.col
          })(),
          memo: find(/^적요$|^내용$|^거래내용$/),
          status: -1,
          foreign: -1,
        }
      : {
          headerRow: r,
          kind: 'card',
          date: d.col,
          merchant: m.col,
          amount: a.col,
          status: st.s >= 40 ? st.col : -1,
          foreign: fx,
          taxType: find(/과세유형|가맹점유형|과세구분/),
          bizNo: find(/사업자(등록)?번호/),
        }
    if (map.memo === map.merchant) map.memo = -1
    if (!best || total > best.total) best = { row: r, total: total + (isBank ? 30 : 0), map }
  }
  if (best) return best.map
  return guessByContent(t)
}

/** 머리글이 없을 때: 날짜처럼 보이는 열, 숫자 열, 글자 열로 추정 */
function guessByContent(t: Table): ColumnMap | null {
  const sample = t.slice(0, 30)
  const width = Math.max(0, ...sample.map((r) => r.length))
  const ratio = (f: (v: Cell) => boolean, c: number) =>
    sample.filter((r) => f(r[c] ?? null)).length / Math.max(1, sample.length)
  let date = -1
  let amount = -1
  let merchant = -1
  let bd = 0
  let ba = 0
  let bm = 0
  for (let c = 0; c < width; c++) {
    const d = ratio((v) => parseDate(v) !== null, c)
    if (d > bd) {
      bd = d
      date = c
    }
  }
  for (let c = 0; c < width; c++) {
    if (c === date) continue
    const a = ratio((v) => {
      const n = parseAmount(v)
      return n !== null && Math.abs(n) >= 100
    }, c)
    if (a > ba) {
      ba = a
      amount = c
    }
  }
  for (let c = 0; c < width; c++) {
    if (c === date || c === amount) continue
    const m = ratio((v) => /[가-힣A-Za-z]{2,}/.test(String(v ?? '')), c)
    if (m > bm) {
      bm = m
      merchant = c
    }
  }
  if (bd < 0.5 || ba < 0.5 || bm < 0.5) return null
  return { headerRow: -1, date, merchant, amount, status: -1 }
}

/** 표 → 거래 목록 (합계·소계 행 제외, 취소 표시) */
export function extractTxns(t: Table, map: ColumnMap): Txn[] {
  const out: Txn[] = []
  for (let r = map.headerRow + 1; r < t.length; r++) {
    const row = t[r]
    const rawMerchant = String(row[map.merchant] ?? '').trim()
    const rawDate = row[map.date] ?? null
    if (!rawMerchant && (rawDate === null || rawDate === '')) continue
    if (/^(합계|소계|총계|total)/i.test(rawMerchant) || /^(합계|소계|총계)/.test(String(rawDate ?? ''))) continue
    const date = parseDate(rawDate)
    const amount = parseAmount(row[map.amount] ?? null)
    // 날짜도 금액도 없는 행은 명세서 바닥글(카드사명·주소·안내문 등)로 보고 건너뜀
    if (!date && amount === null) continue
    const canceled =
      (map.status >= 0 && isCanceledText(row[map.status])) || isCanceledText(rawMerchant) || (amount !== null && amount < 0)
    if (map.kind === 'bank' && !(amount && amount > 0)) continue // 통장: 출금만 가져옴(입금 행 제외)
    const opt = (i?: number) => (i !== undefined && i >= 0 ? String(row[i] ?? '').trim() || undefined : undefined)
    const fx = map.foreign !== undefined && map.foreign >= 0 ? parseAmountDecimal(row[map.foreign] ?? null) : null
    const foreign = !amount && fx ? fx : undefined
    const problem = !date
      ? '날짜를 읽지 못함'
      : amount === null && !foreign
        ? '금액을 읽지 못함'
        : !rawMerchant
          ? '가맹점 없음'
          : undefined
    out.push({
      row: r,
      date,
      merchant: rawMerchant,
      amount: foreign ? 0 : amount,
      canceled: map.kind === 'bank' ? false : canceled,
      foreign,
      taxType: opt(map.taxType),
      bizNo: opt(map.bizNo),
      memo: opt(map.memo),
      problem,
    })
  }
  return out
}

/** 가맹점명 정규화 (학습·중복 판정 키) */
export function merchantKey(name: string): string {
  return name
    .normalize('NFKC') // 전각 문자(２５１１국민연금 등) → 반각
    .toLowerCase()
    .replace(/\(주\)|㈜|주식회사|\(유\)|유한회사/g, '')
    .replace(/[^\p{L}\p{N}]/gu, '')
    .slice(0, 40)
}

/** 과세유형 원문 → 부가세 포함 여부: 일반과세자만 true, 면세·간이는 false, 모르면 null */
export function vatFromTaxType(t?: string): boolean | null {
  if (!t) return null
  const s = t.replace(/\s/g, '')
  if (/면세|비과세|간이/.test(s)) return false
  if (/일반/.test(s)) return true
  return null
}
