/**
 * 카드사 내역 파일 → 2차원 문자열 표
 * - .xlsx: ExcelJS (필요할 때만 불러옴)
 * - .csv/.txt: UTF-8, 깨지면 EUC-KR(CP949) 로 다시 해석
 * - .xls: 카드사 파일에 흔한 'HTML 표' 형식, 진짜 옛 엑셀(BIFF8)은 자체 읽기(xlsBiff.ts) — 외부 라이브러리 없음
 */
export type Cell = string | number | Date | null
export type Table = Cell[][]

export class ImportFileError extends Error {}

export const MAX_FILE_BYTES = 10 * 1024 * 1024

const OLE_MAGIC = [0xd0, 0xcf, 0x11, 0xe0]
const ZIP_MAGIC = [0x50, 0x4b, 0x03, 0x04]
const startsWith = (b: Uint8Array, m: number[]) => m.every((x, i) => b[i] === x)

function decodeText(buf: ArrayBuffer): string {
  const utf8 = new TextDecoder('utf-8').decode(buf)
  // 대체 문자(�)가 많으면 한국 카드사 CSV 에 흔한 CP949 로 다시 해석
  const bad = (utf8.match(/�/g) ?? []).length
  if (bad > 3) {
    try {
      return new TextDecoder('euc-kr').decode(buf)
    } catch {
      /* 지원 안 하는 브라우저는 UTF-8 결과 사용 */
    }
  }
  return utf8.replace(/^﻿/, '')
}

/** RFC4180 수준 CSV 파서 (따옴표·쉼표·줄바꿈) — 탭 구분도 자동 감지 */
export function parseCsv(text: string): Table {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? ''
  const sep = (firstLine.match(/\t/g) ?? []).length > (firstLine.match(/,/g) ?? []).length ? '\t' : ','
  const rows: Table = []
  let row: Cell[] = []
  let cur = ''
  let q = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (q) {
      if (c === '"' && text[i + 1] === '"') {
        cur += '"'
        i++
      } else if (c === '"') q = false
      else cur += c
    } else if (c === '"') q = true
    else if (c === sep) {
      row.push(cur)
      cur = ''
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      row.push(cur)
      rows.push(row)
      row = []
      cur = ''
    } else cur += c
  }
  if (cur !== '' || row.length) {
    row.push(cur)
    rows.push(row)
  }
  return rows.filter((r) => r.some((x) => String(x ?? '').trim() !== ''))
}

/** HTML 표 → Table (가장 행이 많은 표 사용) */
export function parseHtmlTable(html: string): Table {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const tables = [...doc.querySelectorAll('table')]
  if (!tables.length) throw new ImportFileError('파일에서 표를 찾지 못했습니다.')
  const best = tables.reduce((a, b) => (b.rows.length > a.rows.length ? b : a))
  return [...best.rows]
    .map((tr) => [...tr.cells].map((td) => (td.textContent ?? '').replace(/\s+/g, ' ').trim()))
    .filter((r) => r.some((x) => x !== ''))
}

async function parseXlsx(buf: ArrayBuffer): Promise<Table> {
  const { default: ExcelJS } = await import('exceljs')
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(buf)
  // 내용이 가장 많은 시트 사용
  const ws = wb.worksheets.reduce((a, b) => (b.actualRowCount > a.actualRowCount ? b : a))
  const out: Table = []
  ws.eachRow({ includeEmpty: false }, (r) => {
    const row: Cell[] = []
    for (let c = 1; c <= r.cellCount; c++) {
      const v = r.getCell(c).value as unknown
      if (v == null) row.push(null)
      else if (v instanceof Date || typeof v === 'number') row.push(v)
      else if (typeof v === 'object' && v && 'result' in v) row.push((v as { result: Cell }).result ?? null)
      else if (typeof v === 'object' && v && 'richText' in v)
        row.push((v as { richText: { text: string }[] }).richText.map((t) => t.text).join(''))
      else if (typeof v === 'object' && v && 'text' in v) row.push(String((v as { text: string }).text))
      else row.push(String(v))
    }
    out.push(row)
  })
  return out
}

export async function readTableFile(file: File): Promise<Table> {
  if (file.size > MAX_FILE_BYTES) throw new ImportFileError('파일이 너무 큽니다. 10MB 이하로 올려 주세요.')
  const buf = await file.arrayBuffer()
  const head = new Uint8Array(buf.slice(0, 8))
  const name = file.name.toLowerCase()

  if (startsWith(head, ZIP_MAGIC)) return parseXlsx(buf)
  if (startsWith(head, OLE_MAGIC)) {
    const { readXlsBiff, XlsReadError } = await import('./xlsBiff')
    try {
      return readXlsBiff(buf)
    } catch (e) {
      if (e instanceof XlsReadError)
        throw new ImportFileError(
          `옛 엑셀(.xls) 파일을 읽지 못했습니다(${e.message}). 엑셀에서 [다른 이름으로 저장] → ".xlsx"로 저장해 다시 올려 주세요.`,
        )
      throw e
    }
  }
  const text = decodeText(buf)
  if (/<table[\s>]/i.test(text.slice(0, 200_000))) return parseHtmlTable(text)
  if (name.endsWith('.csv') || name.endsWith('.txt') || name.endsWith('.xls') || /[,\t]/.test(text.slice(0, 2000)))
    return parseCsv(text)
  throw new ImportFileError('지원하지 않는 파일 형식입니다. .xlsx, .csv 파일을 올려 주세요.')
}
