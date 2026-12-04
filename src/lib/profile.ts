import { deleteField, doc, serverTimestamp, setDoc } from 'firebase/firestore'
import { getDb } from './firebase'
import { SCHEMA_VERSION, paths, type BusinessType } from './schema'

export const BUSINESS_TYPE_LABEL: Record<BusinessType, string> = {
  freelancer: '프리랜서 (3.3% 원천징수)',
  sole_proprietor: '개인사업자 (세금계산서 발행)',
}
export const BUSINESS_NAME_MAX = 50

export type ProfileInput = { businessType?: BusinessType; businessName: string; startDate: string }

export function validateProfile(p: ProfileInput) {
  const out: Partial<Record<keyof ProfileInput, string>> = {}
  if (p.businessName.trim().length > BUSINESS_NAME_MAX) out.businessName = `${BUSINESS_NAME_MAX}자 이내로 입력해 주세요.`
  if (p.startDate && (!/^\d{4}-\d{2}-\d{2}$/.test(p.startDate) || Number.isNaN(new Date(p.startDate).getTime())))
    out.startDate = '날짜를 확인해 주세요.'
  return out
}

/** 사업 정보 저장 (users/{uid} 문서에 병합 — 빈 값은 지움) */
export async function saveProfile(uid: string, p: ProfileInput) {
  const db = getDb()
  if (!db) throw new Error('데이터베이스 설정이 없습니다.')
  const name = p.businessName.trim()
  await setDoc(
    doc(db, paths.user(uid)),
    {
      schemaVersion: SCHEMA_VERSION,
      businessType: p.businessType ?? deleteField(),
      businessName: name || deleteField(),
      startDate: p.startDate || deleteField(),
      updatedAt: serverTimestamp(),
    },
    { merge: true },
  )
}
