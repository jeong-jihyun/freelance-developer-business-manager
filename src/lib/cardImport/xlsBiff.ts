/**
 * 옛 엑셀(.xls, BIFF8) 최소 읽기 — 외부 라이브러리 없이 첫 번째 워크시트의 셀 값만 읽습니다.
 *
 * 구조: OLE 복합 문서(CFB) 안의 'Workbook' 스트림 → BIFF 레코드
 * 지원 레코드: BOUNDSHEET, SST(+CONTINUE), LABELSST, LABEL, NUMBER, RK, MULRK, FORMULA(+STRING), BOOLERR
 * 서식·병합·수식 계산은 하지 않습니다(카드 내역 표 읽기 용도). 손상·조작된 파일은 오류로 처리합니다.
 */
import type { Cell, Table } from './readFile'

export class XlsReadError extends Error {}

const MAX_ROWS = 20000
const MAX_COLS = 256

/* ---------------- CFB (OLE 복합 문서) ---------------- */

const ENDOFCHAIN = 0xfffffffe
const FREESECT = 0xffffffff

function readCfbStream(buf: ArrayBuffer, wanted: string[]): Uint8Array {
  const dv = new DataView(buf)
  const u8 = new Uint8Array(buf)
  if (u8.length < 512 || dv.getUint32(0, true) !== 0xe011cfd0) throw new XlsReadError('OLE 파일이 아닙니다.')
  const secShift = dv.getUint16(0x1e, true)
  const miniShift = dv.getUint16(0x20, true)
  if (secShift !== 9 && secShift !== 12) throw new XlsReadError('지원하지 않는 섹터 크기입니다.')
  const secSize = 1 << secShift
  const miniSize = 1 << miniShift
  const nFat = dv.getUint32(0x2c, true)
  const firstDir = dv.getUint32(0x30, true)
  const miniCutoff = dv.getUint32(0x38, true)
  const firstMiniFat = dv.getUint32(0x3c, true)
  const firstDifat = dv.getUint32(0x44, true)
  const nDifat = dv.getUint32(0x48, true)
  const totalSectors = Math.floor((u8.length - 512) / secSize)

  const secOff = (s: number) => {
    if (s >= totalSectors) throw new XlsReadError('파일 구조가 손상되었습니다.')
    return 512 + s * secSize
  }

  // DIFAT → FAT 섹터 목록
  const fatSecs: number[] = []
  for (let i = 0; i < 109 && fatSecs.length < nFat; i++) {
    const s = dv.getUint32(0x4c + i * 4, true)
    if (s !== FREESECT) fatSecs.push(s)
  }
  let d = firstDifat
  for (let k = 0; k < nDifat && d !== ENDOFCHAIN && d !== FREESECT; k++) {
    const off = secOff(d)
    const per = secSize / 4 - 1
    for (let i = 0; i < per && fatSecs.length < nFat; i++) {
      const s = dv.getUint32(off + i * 4, true)
      if (s !== FREESECT) fatSecs.push(s)
    }
    d = dv.getUint32(off + per * 4, true)
  }
  const fat = new Uint32Array(fatSecs.length * (secSize / 4))
  fatSecs.forEach((s, i) => {
    const off = secOff(s)
    for (let j = 0; j < secSize / 4; j++) fat[i * (secSize / 4) + j] = dv.getUint32(off + j * 4, true)
  })

  const chain = (start: number, table: Uint32Array, limit: number) => {
    const out: number[] = []
    let s = start
    while (s !== ENDOFCHAIN && s !== FREESECT) {
      if (s >= table.length || out.length > limit) throw new XlsReadError('파일 구조가 손상되었습니다.')
      out.push(s)
      s = table[s]
    }
    return out
  }
  const readBig = (start: number, size?: number) => {
    const secs = chain(start, fat, totalSectors)
    const out = new Uint8Array(secs.length * secSize)
    secs.forEach((s, i) => out.set(u8.subarray(secOff(s), secOff(s) + secSize), i * secSize))
    return size === undefined ? out : out.subarray(0, size)
  }

  // 디렉터리
  const dir = readBig(firstDir)
  const ddv = new DataView(dir.buffer, dir.byteOffset, dir.byteLength)
  type Entry = { name: string; type: number; start: number; size: number }
  const entries: Entry[] = []
  for (let off = 0; off + 128 <= dir.length; off += 128) {
    const nameLen = ddv.getUint16(off + 0x40, true)
    let name = ''
    for (let i = 0; i < Math.max(0, nameLen / 2 - 1) && i < 32; i++) name += String.fromCharCode(ddv.getUint16(off + i * 2, true))
    entries.push({ name, type: dir[off + 0x42], start: ddv.getUint32(off + 0x74, true), size: ddv.getUint32(off + 0x78, true) })
  }
  const root = entries.find((e) => e.type === 5)
  const target = entries.find((e) => e.type === 2 && wanted.includes(e.name))
  if (!target) throw new XlsReadError('엑셀 통합 문서 스트림을 찾지 못했습니다.')

  if (target.size >= miniCutoff || !root) return readBig(target.start, target.size)

  // 작은 스트림: 미니 스트림에서 읽기
  const miniFatBytes = firstMiniFat === ENDOFCHAIN ? new Uint8Array(0) : readBig(firstMiniFat)
  const miniFat = new Uint32Array(miniFatBytes.buffer.slice(miniFatBytes.byteOffset, miniFatBytes.byteOffset + miniFatBytes.byteLength))
  const miniStream = readBig(root.start, root.size)
  const secs = chain(target.start, miniFat, miniStream.length / miniSize + 1)
  const out = new Uint8Array(secs.length * miniSize)
  secs.forEach((s, i) => out.set(miniStream.subarray(s * miniSize, (s + 1) * miniSize), i * miniSize))
  return out.subarray(0, target.size)
}

/* ---------------- BIFF8 ---------------- */

type Rec = { type: number; data: Uint8Array }

function* records(wb: Uint8Array, start = 0): Generator<Rec & { offset: number }> {
  let p = start
  while (p + 4 <= wb.length) {
    const type = wb[p] | (wb[p + 1] << 8)
    const len = wb[p + 2] | (wb[p + 3] << 8)
    const offset = p
    p += 4
    if (p + len > wb.length) return
    yield { type, data: wb.subarray(p, p + len), offset }
    p += len
  }
}

const u16 = (b: Uint8Array, o: number) => b[o] | (b[o + 1] << 8)
const u32 = (b: Uint8Array, o: number) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0
const f64 = (b: Uint8Array, o: number) => new DataView(b.buffer, b.byteOffset + o, 8).getFloat64(0, true)

function decodeRk(rk: number): number {
  let v: number
  if (rk & 2) {
    v = rk >> 2 // 30비트 부호 있는 정수
  } else {
    const dv = new DataView(new ArrayBuffer(8))
    dv.setUint32(4, rk & 0xfffffffc, true)
    dv.setUint32(0, 0, true)
    v = dv.getFloat64(0, true)
  }
  return rk & 1 ? v / 100 : v
}

/** 여러 레코드(SST+CONTINUE)에 걸친 바이트를 차례로 읽는 도우미 */
class SegReader {
  private seg = 0
  private pos = 0
  private segs: Uint8Array[]
  constructor(segs: Uint8Array[]) {
    this.segs = segs
  }
  private ensure() {
    while (this.seg < this.segs.length && this.pos >= this.segs[this.seg].length) {
      this.seg++
      this.pos = 0
    }
    if (this.seg >= this.segs.length) throw new XlsReadError('문자열 표가 손상되었습니다.')
  }
  atSegStart() {
    return this.pos === 0
  }
  byte() {
    this.ensure()
    return this.segs[this.seg][this.pos++]
  }
  u16() {
    return this.byte() | (this.byte() << 8)
  }
  u32() {
    return (this.u16() | (this.u16() << 16)) >>> 0
  }
  skip(n: number) {
    for (let i = 0; i < n; i++) this.byte()
  }
  /** 문자 읽기: 레코드 경계를 넘으면 새 옵션 바이트(압축 여부)를 읽음 */
  chars(cch: number, high: boolean) {
    let s = ''
    let wide = high
    for (let i = 0; i < cch; i++) {
      if (this.pos >= (this.segs[this.seg]?.length ?? 0)) {
        this.seg++
        this.pos = 0
        if (this.seg >= this.segs.length) throw new XlsReadError('문자열 표가 손상되었습니다.')
        wide = (this.byte() & 1) === 1
      }
      s += String.fromCharCode(wide ? this.u16() : this.byte())
    }
    return s
  }
}

function readSst(segs: Uint8Array[]): string[] {
  const r = new SegReader(segs)
  r.u32() // 총 참조 수
  const unique = r.u32()
  const out: string[] = []
  for (let i = 0; i < unique && i < 200000; i++) {
    const cch = r.u16()
    const flags = r.byte()
    const runs = flags & 0x08 ? r.u16() : 0
    const ext = flags & 0x04 ? r.u32() : 0
    out.push(r.chars(cch, (flags & 1) === 1))
    r.skip(runs * 4 + ext)
  }
  return out
}

/** LABEL / STRING 레코드의 XLUnicodeString */
function readShortString(b: Uint8Array, o: number): string {
  const cch = u16(b, o)
  const high = b[o + 2] & 1
  let s = ''
  for (let i = 0; i < cch; i++) s += String.fromCharCode(high ? u16(b, o + 3 + i * 2) : b[o + 3 + i])
  return s
}

export function readXlsBiff(buf: ArrayBuffer): Table {
  const wb = readCfbStream(buf, ['Workbook', 'Book'])

  // 1) 통합 문서 전역: 시트 위치, 공유 문자열
  let sheetOffset = -1
  const sstSegs: Uint8Array[] = []
  let inSst = false
  for (const rec of records(wb)) {
    if (rec.type === 0x0085 && sheetOffset < 0) {
      // BOUNDSHEET: [lbPlyPos u32][hsState u8][dt u8] — dt 0 = 워크시트
      if (rec.data[5] === 0) sheetOffset = u32(rec.data, 0)
    } else if (rec.type === 0x00fc) {
      sstSegs.push(rec.data)
      inSst = true
      continue
    } else if (rec.type === 0x003c && inSst) {
      sstSegs.push(rec.data)
      continue
    } else if (rec.type === 0x000a) {
      break // 전역 영역 EOF
    }
    inSst = false
  }
  if (sheetOffset < 0) throw new XlsReadError('워크시트를 찾지 못했습니다.')
  const sst = sstSegs.length ? readSst(sstSegs) : []

  // 2) 시트 셀
  const cells = new Map<number, Map<number, Cell>>()
  let maxRow = -1
  let maxCol = -1
  const put = (r: number, c: number, v: Cell) => {
    if (r >= MAX_ROWS || c >= MAX_COLS) return
    if (!cells.has(r)) cells.set(r, new Map())
    cells.get(r)!.set(c, v)
    if (r > maxRow) maxRow = r
    if (c > maxCol) maxCol = c
  }
  let pendingFormula: [number, number] | null = null
  let started = false
  for (const rec of records(wb, sheetOffset)) {
    const b = rec.data
    switch (rec.type) {
      case 0x0809: // BOF
        if (started) return finish()
        started = true
        break
      case 0x000a: // EOF
        return finish()
      case 0x00fd: // LABELSST
        put(u16(b, 0), u16(b, 2), sst[u32(b, 6)] ?? '')
        break
      case 0x0204: // LABEL
        put(u16(b, 0), u16(b, 2), readShortString(b, 6))
        break
      case 0x0203: // NUMBER
        put(u16(b, 0), u16(b, 2), f64(b, 6))
        break
      case 0x027e: // RK
        put(u16(b, 0), u16(b, 2), decodeRk(u32(b, 6)))
        break
      case 0x00bd: {
        // MULRK: row, colFirst, (xf, rk)*, colLast
        const row = u16(b, 0)
        const first = u16(b, 2)
        const n = (b.length - 6) / 6
        for (let i = 0; i < n; i++) put(row, first + i, decodeRk(u32(b, 4 + i * 6 + 2)))
        break
      }
      case 0x0006: {
        // FORMULA: 계산 결과만 사용
        const row = u16(b, 0)
        const col = u16(b, 2)
        if (b[12] === 0xff && b[13] === 0xff) {
          if (b[6] === 0) pendingFormula = [row, col] // 다음 STRING 레코드
          else if (b[6] === 1) put(row, col, b[8] ? 'TRUE' : 'FALSE')
        } else put(row, col, f64(b, 6))
        break
      }
      case 0x0207: // STRING (수식 문자열 결과)
        if (pendingFormula) put(pendingFormula[0], pendingFormula[1], readShortString(b, 0))
        pendingFormula = null
        break
      case 0x0205: // BOOLERR
        if (b[7] === 0) put(u16(b, 0), u16(b, 2), b[6] ? 'TRUE' : 'FALSE')
        break
    }
  }
  return finish()

  function finish(): Table {
    const out: Table = []
    for (let r = 0; r <= maxRow; r++) {
      const row = cells.get(r)
      out.push(Array.from({ length: maxCol + 1 }, (_, c) => row?.get(c) ?? null))
    }
    return out.filter((r) => r.some((v) => v !== null && String(v).trim() !== ''))
  }
}
