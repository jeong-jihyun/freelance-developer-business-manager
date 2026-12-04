import { deleteField, doc, serverTimestamp, setDoc } from 'firebase/firestore'
import { toYMD, type YM } from './dates'
import { getDb } from './firebase'
import { billingId, paths, type Billing, type Client, type TaxMode } from './schema'

export const TAX_MODE_LABEL: Record<TaxMode, string> = {
  invoice: '세금계산서 (VAT 10% 별도)',
  withholding: '3.3% 원천징수',
}

export const TAX_MODE_SHORT: Record<TaxMode, string> = {
  invoice: '세금계산서',
  withholding: '3.3%',
}

export const VAT_RATE = 0.1

/** 10원 미만 절사 (원천징수 세액 참고 계산) */
const floor10 = (n: number) => Math.floor(n / 10) * 10

export type BillingCalc =
  | { mode: 'invoice'; supply: number; vat: number; total: number }
  | { mode: 'withholding'; supply: number; incomeTax: number; localTax: number; net: number }

/**
 * 청구 금액 계산 (참고값)
 * - 세금계산서: 부가세 = 공급가액 × 10% (원 미만 절사), 청구액 = 공급가액 + 부가세
 * - 3.3% 원천징수: 소득세 3% (10원 미만 절사) + 지방소득세 = 소득세의 10% (10원 미만 절사), 실수령액 = 지급액 − 세액
 */
export function calcBilling(supply: number, mode: TaxMode): BillingCalc {
  const s = Math.max(0, Math.round(supply || 0))
  if (mode === 'withholding') {
    const incomeTax = floor10(s * 0.03)
    const localTax = floor10(incomeTax * 0.1)
    return { mode, supply: s, incomeTax, localTax, net: s - incomeTax - localTax }
  }
  const vat = Math.floor(s * VAT_RATE)
  return { mode, supply: s, vat, total: s + vat }
}

export const clientTaxMode = (c: Pick<Client, 'taxMode'>): TaxMode => c.taxMode ?? 'invoice'

/** 화면 표시용 청구 행: 저장된 기록(확정) 또는 기본값 기반 예정 */
export type BillingView = {
  clientId: string
  ym: YM
  supplyAmount: number
  taxMode: TaxMode
  invoiceIssued: boolean
  paid: boolean
  paidAt?: string
  /** 아직 저장되지 않은 예정값 */
  planned: boolean
}

export function billingView(client: Client, ym: YM, saved?: Billing): BillingView | null {
  if (saved) {
    return {
      clientId: client.id,
      ym,
      supplyAmount: saved.supplyAmount ?? 0,
      taxMode: saved.taxMode ?? clientTaxMode(client),
      invoiceIssued: !!saved.invoiceIssued,
      paid: !!saved.paid,
      paidAt: saved.paidAt,
      planned: false,
    }
  }
  if ((client.status ?? 'active') === 'active' && client.defaultSupplyAmount != null) {
    return {
      clientId: client.id,
      ym,
      supplyAmount: client.defaultSupplyAmount,
      taxMode: clientTaxMode(client),
      invoiceIssued: false,
      paid: false,
      planned: true,
    }
  }
  return null
}

export type BillingPatch = Partial<Pick<Billing, 'supplyAmount' | 'invoiceIssued' | 'paid' | 'paidAt'>>

/**
 * 청구 저장(확정). 예정 상태에서 체크만 해도 현재 금액으로 확정 저장됩니다.
 * 입금 체크 시 입금일이 없으면 오늘, 입금 해제 시 입금일 삭제.
 */
export async function saveBilling(uid: string, view: BillingView, patch: BillingPatch) {
  const db = getDb()
  if (!db) throw new Error('데이터베이스 설정이 없습니다.')
  const supply = patch.supplyAmount ?? view.supplyAmount
  if (!Number.isInteger(supply) || supply < 0) throw new Error('0 이상의 금액을 입력해 주세요.')
  const data: Record<string, unknown> = {
    clientId: view.clientId,
    ym: view.ym,
    supplyAmount: supply,
    taxMode: view.taxMode,
    vatRate: view.taxMode === 'invoice' ? VAT_RATE : 0,
    invoiceIssued: patch.invoiceIssued ?? view.invoiceIssued,
    paid: patch.paid ?? view.paid,
    updatedAt: serverTimestamp(),
  }
  if (view.planned) data.createdAt = serverTimestamp()
  if (patch.paid === true) data.paidAt = patch.paidAt ?? view.paidAt ?? toYMD(new Date())
  else if (patch.paid === false) data.paidAt = deleteField()
  else if (patch.paidAt) data.paidAt = patch.paidAt
  await setDoc(doc(db, paths.billings(uid), billingId(view.clientId, view.ym)), data, { merge: true })
}

export type MonthTotals = {
  supply: number
  vat: number
  withholding: number
  count: number
  paidCount: number
  issuedNeeded: number
  issuedCount: number
}

/** 확정된 청구만 합산 (사용자 결정: 매출 = 공급가액 합계) */
export function monthTotals(billings: Billing[], ym: YM): MonthTotals {
  const t: MonthTotals = { supply: 0, vat: 0, withholding: 0, count: 0, paidCount: 0, issuedNeeded: 0, issuedCount: 0 }
  for (const b of billings) {
    if (b.ym !== ym) continue
    const c = calcBilling(b.supplyAmount, b.taxMode ?? 'invoice')
    t.supply += c.supply
    t.count += 1
    if (b.paid) t.paidCount += 1
    if (c.mode === 'invoice') {
      t.vat += c.vat
      if (c.supply > 0) {
        t.issuedNeeded += 1
        if (b.invoiceIssued) t.issuedCount += 1
      }
    } else {
      t.withholding += c.incomeTax + c.localTax
    }
  }
  return t
}

/** 지난달 세금계산서 미발행 거래처 (확정 기록 기준) */
export function unissuedInvoices(billings: Billing[], clients: Client[], ym: YM) {
  return billings
    .filter((b) => b.ym === ym && (b.taxMode ?? 'invoice') === 'invoice' && b.supplyAmount > 0 && !b.invoiceIssued)
    .map((b) => ({ billing: b, client: clients.find((c) => c.id === b.clientId) }))
    .filter((x): x is { billing: Billing; client: Client } => !!x.client)
}
