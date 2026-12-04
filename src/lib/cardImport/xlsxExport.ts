/**
 * 엑셀(.xlsx) 내려받기 3종 — ExcelJS 는 필요할 때만 불러옴
 * 1) 장부(매출·경비·월별 집계)  2) 업로드 표준 양식  3) 가져오기 분석 결과
 */
import { calcBilling } from '../billing'
import { EVIDENCE_LABEL, EXPENSE_CATEGORY_LABEL, expenseVat, incomeVat, summarizeYear } from '../ledger'
import type { Billing, Client, Expense, OtherIncome } from '../schema'
import type { ImportRow } from './commit'

type Workbook = import('exceljs').Workbook
type Worksheet = import('exceljs').Worksheet

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
const WON = '#,##0'

async function newBook(): Promise<Workbook> {
  const { default: ExcelJS } = await import('exceljs')
  const wb = new ExcelJS.Workbook()
  wb.creator = 'DevBiz Manager'
  wb.created = new Date()
  return wb
}

function sheet(wb: Workbook, name: string, columns: { header: string; key: string; width: number; money?: boolean }[]) {
  const ws = wb.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1 }] })
  ws.columns = columns.map((c) => ({ header: c.header, key: c.key, width: c.width, style: c.money ? { numFmt: WON } : {} }))
  const head = ws.getRow(1)
  head.font = { bold: true, color: { argb: 'FFFFFFFF' } }
  head.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF17243A' } }
  head.alignment = { vertical: 'middle' }
  head.height = 22
  return ws
}

async function save(wb: Workbook, filename: string) {
  const buf = await wb.xlsx.writeBuffer()
  const url = URL.createObjectURL(new Blob([buf], { type: XLSX_MIME }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const lastDay = (ym: string) => {
  const [y, m] = ym.split('-').map(Number)
  return `${ym}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`
}

/** 1) 장부 엑셀: 매출 / 경비 / 월별 집계 시트 */
export async function exportLedgerXlsx(
  year: number,
  billings: Billing[],
  clients: Client[],
  expenses: Expense[],
  incomes: OtherIncome[],
) {
  const wb = await newBook()
  const name = new Map(clients.map((c) => [c.id, c.name]))

  const sales = sheet(wb, '매출', [
    { header: '구분', key: 'kind', width: 10 },
    { header: '날짜', key: 'date', width: 12 },
    { header: '거래처·항목', key: 'name', width: 26 },
    { header: '방식', key: 'mode', width: 14 },
    { header: '공급가액', key: 'supply', width: 14, money: true },
    { header: '부가세(참고)', key: 'vat', width: 13, money: true },
    { header: '원천징수(참고)', key: 'wh', width: 14, money: true },
    { header: '입금', key: 'paid', width: 16 },
  ])
  for (const b of billings.filter((b) => b.ym.startsWith(`${year}-`) && b.supplyAmount).sort((a, b) => a.ym.localeCompare(b.ym))) {
    const c = calcBilling(b.supplyAmount, b.taxMode ?? 'invoice')
    sales.addRow({
      kind: '청구',
      date: lastDay(b.ym),
      name: `${name.get(b.clientId) ?? '삭제된 거래처'} (${Number(b.ym.slice(5))}월)`,
      mode: c.mode === 'invoice' ? '세금계산서' : '3.3% 원천징수',
      supply: c.supply,
      vat: c.mode === 'invoice' ? c.vat : 0,
      wh: c.mode === 'withholding' ? c.incomeTax + c.localTax : 0,
      paid: b.paid ? `입금 ${b.paidAt ?? ''}`.trim() : '미입금',
    })
  }
  for (const x of incomes.filter((x) => x.ym.startsWith(`${year}-`)).sort((a, b) => a.date.localeCompare(b.date))) {
    sales.addRow({ kind: '기타', date: x.date, name: x.name, mode: x.vatCharged ? '부가세 별도' : '', supply: x.amount, vat: incomeVat(x), wh: 0, paid: x.memo ?? '' })
  }

  const exp = sheet(wb, '경비', [
    { header: '날짜', key: 'date', width: 12 },
    { header: '항목', key: 'name', width: 26 },
    { header: '분류', key: 'cat', width: 18 },
    { header: '증빙', key: 'ev', width: 16 },
    { header: '공급가액(참고)', key: 'supply', width: 14, money: true },
    { header: '부가세(참고)', key: 'vat', width: 13, money: true },
    { header: '합계', key: 'total', width: 14, money: true },
    { header: '메모', key: 'memo', width: 36 },
  ])
  for (const e of expenses.filter((e) => e.ym.startsWith(`${year}-`)).sort((a, b) => a.date.localeCompare(b.date))) {
    const v = expenseVat(e)
    exp.addRow({
      date: e.date,
      name: e.name,
      cat: e.category ? EXPENSE_CATEGORY_LABEL[e.category] : '',
      ev: e.evidence ? EVIDENCE_LABEL[e.evidence] : '',
      supply: e.amount - v,
      vat: v,
      total: e.amount,
      memo: e.memo ?? '',
    })
  }

  const s = summarizeYear(year, billings, expenses, incomes)
  const sum = sheet(wb, '월별 집계', [
    { header: '월', key: 'm', width: 10 },
    { header: '매출(공급가액)', key: 'sales', width: 16, money: true },
    { header: '경비', key: 'expense', width: 14, money: true },
    { header: '차액', key: 'net', width: 14, money: true },
    { header: '받은 부가세', key: 'vo', width: 13, money: true },
    { header: '낸 부가세', key: 'vi', width: 13, money: true },
    { header: '원천징수', key: 'wh', width: 12, money: true },
  ])
  const addSum = (label: string, p: (typeof s.months)[number], bold = false) => {
    const r = sum.addRow({ m: label, sales: p.sales, expense: p.expense, net: p.sales - p.expense, vo: p.vatOut, vi: p.vatIn, wh: p.withholding })
    if (bold) r.font = { bold: true }
  }
  s.months.forEach((p, i) => addSum(`${i + 1}월`, p))
  addSum('1기 (1~6월)', s.h1, true)
  addSum('2기 (7~12월)', s.h2, true)
  addSum('연간', s.total, true)
  sum.addRow({})
  sum.addRow({ m: '※ 부가세·원천징수는 입력값으로 계산한 참고값입니다. 신고 전 홈택스 자료로 확인하세요.' })

  await save(wb, `장부_${year}.xlsx`)
}

/** 2) 업로드 표준 양식 */
export async function downloadImportTemplate() {
  const wb = await newBook()
  const ws = sheet(wb, '카드내역', [
    { header: '이용일자', key: 'date', width: 14 },
    { header: '가맹점명', key: 'merchant', width: 28 },
    { header: '이용금액', key: 'amount', width: 14, money: true },
    { header: '취소여부', key: 'status', width: 10 },
  ])
  ws.addRow({ date: '2026-12-01', merchant: 'AWS EMEA', amount: 132000, status: '' })
  ws.addRow({ date: '2026-12-03', merchant: '스타벅스 강남점', amount: 9800, status: '' })
  ws.addRow({ date: '2026-12-05', merchant: '교보문고', amount: 32000, status: '취소' })
  const help = wb.addWorksheet('작성 안내')
  help.columns = [{ width: 90 }]
  ;[
    '카드 내역 업로드 양식 작성 안내',
    '',
    '1. "카드내역" 시트의 예시 3줄을 지우고, 카드사에서 받은 내역을 붙여넣으세요.',
    '2. 이용일자: 2026-12-01, 2026.12.01, 20261201 형식 모두 가능합니다.',
    '3. 가맹점명: 카드사 내역의 가맹점 이름 그대로 넣으세요. 분류는 앱이 추천합니다.',
    '4. 이용금액: 원화 결제 금액(부가세 포함 합계). 쉼표·"원"은 있어도 됩니다.',
    '5. 취소여부: 취소·환불 건은 "취소"라고 적으면 자동으로 제외됩니다.',
    '6. 첫 줄(머리글)은 지우지 마세요.',
  ].forEach((t, i) => {
    const r = help.addRow([t])
    if (i === 0) r.font = { bold: true, size: 13 }
  })
  await save(wb, '카드내역_업로드_양식.xlsx')
}

/** 3) 가져오기 분석 결과 */
export async function exportImportReview(rows: ImportRow[], fileName: string) {
  const wb = await newBook()
  const ws = sheet(wb, '분석 결과', [
    { header: '등록', key: 'inc', width: 7 },
    { header: '날짜', key: 'date', width: 12 },
    { header: '가맹점', key: 'merchant', width: 28 },
    { header: '항목명', key: 'name', width: 24 },
    { header: '금액', key: 'amount', width: 13, money: true },
    { header: '분류', key: 'cat', width: 18 },
    { header: '분류 근거', key: 'src', width: 12 },
    { header: '상태', key: 'state', width: 22 },
  ])
  const SRC = { learned: '학습', rule: '규칙', ai: 'AI', none: '미분류', user: '직접 선택' } as const
  for (const r of rows) {
    ws.addRow({
      inc: r.include && !r.problem && !r.canceled ? 'O' : '',
      date: r.date,
      merchant: r.merchant,
      name: r.name,
      amount: r.amount,
      cat: r.category ? EXPENSE_CATEGORY_LABEL[r.category] : '',
      src: SRC[r.source],
      state:
        r.problem ??
        (r.canceled
          ? '취소·환불'
          : r.duplicate
            ? '이미 장부에 있음'
            : r.foreign && !r.amount
              ? `해외 결제 $${r.foreign} — 원화 입력 필요`
              : (r.excludeReason ?? (r.vatIncluded ? '' : '부가세 없음'))),
    })
  }
  ws.autoFilter = { from: 'A1', to: 'H1' }
  const base = fileName.replace(/\.[^.]+$/, '')
  await save(wb, `분석결과_${base}.xlsx`)
}

export type { Worksheet }
