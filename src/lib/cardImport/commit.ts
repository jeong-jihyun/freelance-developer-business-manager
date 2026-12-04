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
  problem?: string
}

/** 중복 판정 키: 날짜 + 금액 + 가맹점(정규화) */
export const dupKey = (date: string, amount: number, name: string) => `${date}|${amount}|${merchantKey(name)}`

export function existingKeys(expenses: Expense[]): Set<string> {
  return new Set(expenses.map((e) => dupKey(e.date, e.amount, e.name)))
}

/**
 * 선택한 행을 경비로 일괄 등록하고, 사용자가 고른 분류를 가맹점별로 학습 저장
 * - 증빙: 사업용 카드, 부가세 포함(참고) 기본
 */
export async function commitImport(uid: string, rows: ImportRow[], fileName: string) {
  const db = getDb()
  if (!db) throw new Error('데이터베이스 설정이 없습니다.')
  const chosen = rows.filter((r) => r.include && !r.problem && !r.canceled)
  for (let i = 0; i < chosen.length; i += 400) {
    const batch = writeBatch(db)
    for (const r of chosen.slice(i, i + 400)) {
      const ref = doc(collection(db, paths.expenses(uid)))
      const data: Record<string, unknown> = {
        date: r.date,
        ym: r.date.slice(0, 7),
        name: r.name.trim() || r.merchant,
        amount: r.amount,
        evidence: 'card',
        vatIncluded: true,
        memo: `카드 내역 가져오기 · ${fileName}${r.name.trim() !== r.merchant ? ` · 가맹점: ${r.merchant}` : ''}`.slice(0, 300),
        importedFrom: 'card',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }
      if (r.category) data.category = r.category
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
