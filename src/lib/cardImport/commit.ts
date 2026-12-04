import { collection, doc, serverTimestamp, setDoc, writeBatch } from 'firebase/firestore'
import { getDb } from '../firebase'
import { paths, type Expense, type ExpenseCategory } from '../schema'
import { merchantKey } from './parse'

export type ImportRow = {
  id: string
  include: boolean
  date: string
  merchant: string
  /** 장부에 기록할 항목명 (기본 = 가맹점명) */
  name: string
  amount: number
  category: ExpenseCategory | null
  source: 'learned' | 'rule' | 'ai' | 'none' | 'user'
  duplicate: boolean
  canceled: boolean
  /** 해외 결제 외화 금액 — 원화 금액을 사용자가 입력해야 함 */
  foreign?: number
  /** 부가세 포함(매입 부가세 참고 계산) — 카드: 일반과세자 가맹점만 true / 통장 이체: false */
  vatIncluded: boolean
  /** 증빙: 카드 내역 = 사업용 카드, 통장 출금 = 기타(계좌이체) */
  evidence: 'card' | 'other'
  /** 메모에 덧붙일 원본 정보(과세유형·사업자번호·적요) */
  note?: string
  /** 기본 제외 사유(카드대금·본인 이체 등) — 사용자가 다시 선택 가능 */
  excludeReason?: string
  problem?: string
}

/** 중복 판정 키: 날짜 + 금액 + 가맹점(정규화) */
export const dupKey = (date: string, amount: number, name: string) => `${date}|${amount}|${merchantKey(name)}`

/**
 * 기존 장부의 (날짜·금액·가맹점) 건수. 같은 날 같은 곳에서 같은 금액을 두 번 결제한 실제 거래가 있으므로
 * 파일 안의 같은 건끼리는 중복으로 보지 않고, 장부에 이미 있는 건수만큼만 중복으로 표시합니다.
 */
export function existingKeys(expenses: Expense[]): Map<string, number> {
  const m = new Map<string, number>()
  for (const e of expenses) {
    const merchant = /가맹점: (.+)$/.exec(e.memo ?? '')?.[1] ?? e.name
    for (const name of new Set([e.name, merchant])) {
      const k = dupKey(e.date, e.amount, name)
      m.set(k, (m.get(k) ?? 0) + 1)
    }
  }
  return m
}

/**
 * 선택한 행을 경비로 일괄 등록하고, 사용자가 고른 분류를 가맹점별로 학습 저장
 * - 증빙: 사업용 카드, 부가세 포함(참고) 기본
 */
export async function commitImport(uid: string, rows: ImportRow[], fileName: string) {
  const db = getDb()
  if (!db) throw new Error('데이터베이스 설정이 없습니다.')
  const chosen = rows.filter((r) => r.include && !r.problem && !r.canceled && r.amount > 0)
  for (let i = 0; i < chosen.length; i += 400) {
    const batch = writeBatch(db)
    for (const r of chosen.slice(i, i + 400)) {
      const ref = doc(collection(db, paths.expenses(uid)))
      const data: Record<string, unknown> = {
        date: r.date,
        ym: r.date.slice(0, 7),
        name: r.name.trim() || r.merchant,
        amount: r.amount,
        evidence: r.evidence,
        memo: [
          `${r.evidence === 'card' ? '카드 내역' : '통장 출금'} 가져오기 · ${fileName}`,
          r.note,
          r.name.trim() !== r.merchant ? `가맹점: ${r.merchant}` : null,
        ]
          .filter(Boolean)
          .join(' · ')
          .slice(0, 300),
        importedFrom: 'card',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }
      if (r.category) data.category = r.category
      if (r.vatIncluded) data.vatIncluded = true
      batch.set(ref, data)
    }
    await batch.commit()
  }

  // 학습: 사용자가 확인한 분류(직접 수정·AI 추천 포함)를 가맹점 키로 저장
  const learned: Record<string, ExpenseCategory> = {}
  for (const r of chosen) if (r.category && r.source !== 'learned') learned[merchantKey(r.merchant)] = r.category
  if (Object.keys(learned).length) {
    await setDoc(
      doc(db, paths.settings(uid)),
      { merchantCategories: learned, updatedAt: serverTimestamp() },
      { merge: true },
    )
  }
  return chosen.length
}
