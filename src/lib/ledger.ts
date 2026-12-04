/**
 * 장부 (FR-006): 매출(확정 청구 + 기타 매출)·경비 집계, CSV 내보내기
 * 부가세·원천징수 금액은 모두 참고 계산값이며 세무상 판단(적격증빙, 필요경비 인정, 매입세액 공제)은 하지 않습니다.
 */
import { collection, deleteDoc, doc, serverTimestamp, setDoc } from 'firebase/firestore'
import { calcBilling } from './billing'
import { getDb } from './firebase'
import {
  paths,
  type Billing,
  type Client,
  type EvidenceType,
  type Expense,
  type ExpenseCategory,
  type OtherIncome,
} from './schema'

export const EXPENSE_CATEGORY_LABEL: Record<ExpenseCategory, string> = {
  equipment: '장비',
  software: '소프트웨어·클라우드',
  telecom: '통신',
  transport: '교통·차량',
  meals: '식대·접대',
  office: '사무용품',
  education: '교육·도서',
  rent: '임차료',
  insurance: '보험·공과금',
  other: '기타',
}

export const EVIDENCE_LABEL: Record<EvidenceType, string> = {
  card: '사업용 카드',
  cashReceipt: '현금영수증',
  taxInvoice: '세금계산서',
  other: '기타(간이영수증 등)',
}

export const LEDGER_NAME_MAX = 60
export const LEDGER_MEMO_MAX = 300
export const AMOUNT_MAX = 10_000_000_000

/** 부가세 포함 합계 → 매입 부가세(참고): 합계 − round(합계/1.1) */
export const expenseVat = (e: Pick<Expense, 'amount' | 'vatIncluded'>) =>
  e.vatIncluded ? e.amount - Math.round(e.amount / 1.1) : 0

/** 기타 매출 부가세(참고): 공급가액 × 10% (원 미만 절사) */
export const incomeVat = (i: Pick<OtherIncome, 'amount' | 'vatCharged'>) => (i.vatCharged ? Math.floor(i.amount * 0.1) : 0)

export type PeriodSum = {
  /** 매출(공급가액, VAT 제외) = 확정 청구 + 기타 매출 */
  sales: number
  /** 경비(결제 합계) */
  expense: number
  /** 받은 부가세(참고) */
  vatOut: number
  /** 낸 부가세(참고, 부가세 포함 체크한 경비) */
  vatIn: number
  /** 3.3% 원천징수 세액(참고) */
  withholding: number
}

const emptySum = (): PeriodSum => ({ sales: 0, expense: 0, vatOut: 0, vatIn: 0, withholding: 0 })

export type YearSummary = {
  year: number
  months: PeriodSum[]
  h1: PeriodSum
  h2: PeriodSum
  total: PeriodSum
  byCategory: { category: ExpenseCategory; amount: number }[]
}

function add(t: PeriodSum, s: Partial<PeriodSum>) {
  t.sales += s.sales ?? 0
  t.expense += s.expense ?? 0
  t.vatOut += s.vatOut ?? 0
  t.vatIn += s.vatIn ?? 0
  t.withholding += s.withholding ?? 0
}

export function summarizeYear(
  year: number,
  billings: Billing[],
  expenses: Expense[],
  incomes: OtherIncome[],
): YearSummary {
  const months = Array.from({ length: 12 }, emptySum)
  const monthIndex = (ym: string) => (ym.startsWith(`${year}-`) ? Number(ym.slice(5, 7)) - 1 : -1)

  for (const b of billings) {
    const i = monthIndex(b.ym)
    if (i < 0) continue
    const c = calcBilling(b.supplyAmount, b.taxMode ?? 'invoice')
    add(months[i], {
      sales: c.supply,
      vatOut: c.mode === 'invoice' ? c.vat : 0,
      withholding: c.mode === 'withholding' ? c.incomeTax + c.localTax : 0,
    })
  }
  for (const x of incomes) {
    const i = monthIndex(x.ym)
    if (i >= 0) add(months[i], { sales: x.amount, vatOut: incomeVat(x) })
  }
  const cat = new Map<ExpenseCategory, number>()
  for (const e of expenses) {
    const i = monthIndex(e.ym)
    if (i < 0) continue
    add(months[i], { expense: e.amount, vatIn: expenseVat(e) })
    const k = e.category ?? 'other'
    cat.set(k, (cat.get(k) ?? 0) + e.amount)
  }

  const h1 = emptySum()
  const h2 = emptySum()
  months.forEach((m, i) => add(i < 6 ? h1 : h2, m))
  const total = emptySum()
  add(total, h1)
  add(total, h2)
  const byCategory = [...cat.entries()]
    .map(([category, amount]) => ({ category, amount }))
    .sort((a, b) => b.amount - a.amount)
  return { year, months, h1, h2, total, byCategory }
}

/** 원장 목록 행 (전체/매출/경비 탭) */
export type LedgerRow =
  | { kind: 'billing'; id: string; date: string; ym: string; title: string; sub: string; amount: number; link: string }
  | { kind: 'income'; id: string; date: string; ym: string; title: string; sub: string; amount: number; item: OtherIncome }
  | { kind: 'expense'; id: string; date: string; ym: string; title: string; sub: string; amount: number; item: Expense }

const lastDay = (ym: string) => {
  const [y, m] = ym.split('-').map(Number)
  return `${ym}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`
}

export function ledgerRows(
  year: number,
  billings: Billing[],
  clients: Client[],
  expenses: Expense[],
  incomes: OtherIncome[],
): LedgerRow[] {
  const name = new Map(clients.map((c) => [c.id, c.name]))
  const rows: LedgerRow[] = []
  for (const b of billings) {
    if (!b.ym.startsWith(`${year}-`) || !b.supplyAmount) continue
    rows.push({
      kind: 'billing',
      id: `b-${b.id}`,
      date: lastDay(b.ym),
      ym: b.ym,
      title: name.get(b.clientId) ?? '삭제된 거래처',
      sub: `${Number(b.ym.slice(5))}월 청구 · ${(b.taxMode ?? 'invoice') === 'invoice' ? '세금계산서' : '3.3%'}`,
      amount: b.supplyAmount,
      link: `/clients/${b.clientId}`,
    })
  }
  for (const x of incomes) {
    if (!x.ym.startsWith(`${year}-`)) continue
    rows.push({
      kind: 'income',
      id: `i-${x.id}`,
      date: x.date,
      ym: x.ym,
      title: x.name,
      sub: `기타 매출${x.vatCharged ? ' · 부가세 별도' : ''}`,
      amount: x.amount,
      item: x,
    })
  }
  for (const e of expenses) {
    if (!e.ym.startsWith(`${year}-`)) continue
    rows.push({
      kind: 'expense',
      id: `e-${e.id}`,
      date: e.date,
      ym: e.ym,
      title: e.name,
      sub: [e.category ? EXPENSE_CATEGORY_LABEL[e.category] : '분류 없음', e.evidence ? EVIDENCE_LABEL[e.evidence] : null]
        .filter(Boolean)
        .join(' · '),
      amount: e.amount,
      item: e,
    })
  }
  return rows.sort((a, b) => b.date.localeCompare(a.date) || a.kind.localeCompare(b.kind))
}

/* ---------- 저장 ---------- */

function requireDb() {
  const db = getDb()
  if (!db) throw new Error('데이터베이스 설정이 없습니다.')
  return db
}

export type ExpenseInput = Omit<Expense, 'id' | 'ym' | 'createdAt' | 'updatedAt'>
export type IncomeInput = Omit<OtherIncome, 'id' | 'ym' | 'createdAt' | 'updatedAt'>

/** 기능정의서 3. 경비: 항목명 필수, 날짜 유효, 금액 양수 */
export function validateLedgerEntry(x: { date: string; name: string; amount: number; memo?: string }) {
  const e: Partial<Record<'date' | 'name' | 'amount' | 'memo', string>> = {}
  if (!/^\d{4}-\d{2}-\d{2}$/.test(x.date) || Number.isNaN(new Date(x.date).getTime())) e.date = '날짜를 확인해 주세요.'
  const n = x.name.trim()
  if (!n) e.name = '항목명을 입력해 주세요.'
  else if (n.length > LEDGER_NAME_MAX) e.name = `${LEDGER_NAME_MAX}자 이내로 입력해 주세요.`
  if (!Number.isInteger(x.amount) || x.amount <= 0) e.amount = '0보다 큰 금액을 입력해 주세요.'
  else if (x.amount > AMOUNT_MAX) e.amount = '금액이 너무 큽니다. 다시 확인해 주세요.'
  if ((x.memo ?? '').length > LEDGER_MEMO_MAX) e.memo = `메모는 ${LEDGER_MEMO_MAX}자 이내로 입력해 주세요.`
  return e
}

function payload(x: Record<string, unknown>, existing?: { createdAt?: unknown }) {
  const out: Record<string, unknown> = { updatedAt: serverTimestamp(), createdAt: existing?.createdAt ?? serverTimestamp() }
  for (const [k, v] of Object.entries(x)) {
    if (v === undefined || v === '' || v === false) continue
    out[k] = typeof v === 'string' ? v.trim() : v
  }
  out.ym = String(x.date).slice(0, 7)
  return out
}

export async function saveExpense(uid: string, input: ExpenseInput, existing?: Expense) {
  const db = requireDb()
  const ref = existing ? doc(db, paths.expenses(uid), existing.id) : doc(collection(db, paths.expenses(uid)))
  await setDoc(ref, payload(input, existing))
}

export async function saveIncome(uid: string, input: IncomeInput, existing?: OtherIncome) {
  const db = requireDb()
  const ref = existing ? doc(db, paths.incomes(uid), existing.id) : doc(collection(db, paths.incomes(uid)))
  await setDoc(ref, payload(input, existing))
}

export const deleteExpense = (uid: string, id: string) => deleteDoc(doc(requireDb(), paths.expenses(uid), id))
export const deleteIncome = (uid: string, id: string) => deleteDoc(doc(requireDb(), paths.incomes(uid), id))

/* ---------- CSV ---------- */

const csvCell = (v: string | number) => {
  const s = String(v)
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/** 엑셀에서 한글이 깨지지 않도록 UTF-8 BOM 포함 */
export function ledgerCsv(year: number, billings: Billing[], clients: Client[], expenses: Expense[], incomes: OtherIncome[]) {
  const name = new Map(clients.map((c) => [c.id, c.name]))
  const header = ['구분', '날짜', '항목', '거래처·분류', '증빙·방식', '공급가액(원)', '부가세(원, 참고)', '합계(원)', '원천징수(원, 참고)', '입금·메모']
  const lines: (string | number)[][] = []
  for (const b of [...billings].filter((b) => b.ym.startsWith(`${year}-`) && b.supplyAmount).sort((a, b) => a.ym.localeCompare(b.ym))) {
    const c = calcBilling(b.supplyAmount, b.taxMode ?? 'invoice')
    lines.push([
      '매출(청구)',
      lastDay(b.ym),
      `${Number(b.ym.slice(5))}월 청구`,
      name.get(b.clientId) ?? '삭제된 거래처',
      c.mode === 'invoice' ? '세금계산서' : '3.3% 원천징수',
      c.supply,
      c.mode === 'invoice' ? c.vat : 0,
      c.mode === 'invoice' ? c.total : c.supply,
      c.mode === 'withholding' ? c.incomeTax + c.localTax : 0,
      b.paid ? `입금 ${b.paidAt ?? ''}`.trim() : '미입금',
    ])
  }
  for (const x of [...incomes].filter((x) => x.ym.startsWith(`${year}-`)).sort((a, b) => a.date.localeCompare(b.date))) {
    const v = incomeVat(x)
    lines.push(['매출(기타)', x.date, x.name, '', x.vatCharged ? '부가세 별도' : '', x.amount, v, x.amount + v, 0, x.memo ?? ''])
  }
  for (const e of [...expenses].filter((e) => e.ym.startsWith(`${year}-`)).sort((a, b) => a.date.localeCompare(b.date))) {
    const v = expenseVat(e)
    lines.push([
      '경비',
      e.date,
      e.name,
      e.category ? EXPENSE_CATEGORY_LABEL[e.category] : '',
      e.evidence ? EVIDENCE_LABEL[e.evidence] : '',
      e.amount - v,
      v,
      e.amount,
      0,
      e.memo ?? '',
    ])
  }
  return '﻿' + [header, ...lines].map((r) => r.map(csvCell).join(',')).join('\r\n')
}

export function downloadText(filename: string, text: string, type = 'text/csv;charset=utf-8') {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** 기간 내 경비 한 번 조회 (가져오기 중복 판정용) */
export async function fetchExpensesBetween(uid: string, from: string, to: string): Promise<Expense[]> {
  const db = requireDb()
  const { getDocs, query, where } = await import('firebase/firestore')
  const snap = await getDocs(
    query(collection(db, paths.expenses(uid)), where('date', '>=', from), where('date', '<=', to)),
  )
  return snap.docs.map((d) => ({ ...(d.data() as Omit<Expense, 'id'>), id: d.id }))
}
