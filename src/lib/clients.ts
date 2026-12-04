import {
  collection,
  doc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore'
import { getDb } from './firebase'
import { paths, type Client, type ClientStatus, type ContractType } from './schema'

/** 계약 체크 항목 (FR-004). id 는 기존 프로토타입(CK)과 동일하게 유지 */
export const CONTRACT_CHECK_GROUPS: { title: string; items: { id: string; title: string }[] }[] = [
  {
    title: '원청 통보',
    items: [
      { id: 'c1', title: '사업자번호·상호·업태/종목 통보' },
      { id: 'c2', title: '3.3% 원천징수 → 세금계산서 청구 전환 요청' },
      { id: 'c3', title: '원청 회계시스템 거래처 등록 요청' },
    ],
  },
  {
    title: '계약서 확인',
    items: [
      { id: 'k1', title: '공급가액 + VAT 10% 별도 명시' },
      { id: 'k2', title: '지식재산권 귀속' },
      { id: 'k3', title: '하자보수 기간' },
      { id: 'k4', title: '중도 해지·기성고 정산 기준' },
      { id: 'k5', title: '대금 지급일·지연 이자' },
      { id: 'k6', title: 'NDA 범위와 기간' },
      { id: 'k7', title: '재하도급 가능 여부' },
    ],
  },
]

export const CONTRACT_CHECK_IDS = CONTRACT_CHECK_GROUPS.flatMap((g) => g.items.map((i) => i.id))

export const STATUS_LABEL: Record<ClientStatus, string> = {
  review: '계약 검토',
  active: '진행 중',
  ended: '거래 종료',
}

export const STATUS_TONE: Record<ClientStatus, 'info' | 'success' | 'neutral'> = {
  review: 'info',
  active: 'success',
  ended: 'neutral',
}

export const CONTRACT_TYPE_LABEL: Record<ContractType, string> = {
  monthly: '월 계약',
  project: '프로젝트',
  maintenance: '유지보수',
  other: '기타',
}

export const PAYMENT_TERM_PRESETS = ['익월 말일', '익월 10일', '익월 25일', '당월 말일', '검수 후 30일']

export const CLIENT_NAME_MAX = 80
export const MEMO_MAX = 500

export function contractProgress(c: Pick<Client, 'contractChecks'>) {
  const done = CONTRACT_CHECK_IDS.filter((id) => c.contractChecks?.[id]).length
  return { done, total: CONTRACT_CHECK_IDS.length }
}

/** 사업자등록번호: 숫자만 남김 */
export const digitsOnly = (s: string) => s.replace(/\D/g, '')

/** 000-00-00000 형식 */
export function formatBusinessNo(s: string) {
  const d = digitsOnly(s).slice(0, 10)
  if (d.length <= 3) return d
  if (d.length <= 5) return `${d.slice(0, 3)}-${d.slice(3)}`
  return `${d.slice(0, 3)}-${d.slice(3, 5)}-${d.slice(5)}`
}

/** 사업자등록번호 검증번호 확인 (국세청 공개 산식) */
export function isValidBusinessNo(s: string): boolean {
  const d = digitsOnly(s)
  if (d.length !== 10) return false
  const n = d.split('').map(Number)
  const w = [1, 3, 7, 1, 3, 7, 1, 3, 5]
  let sum = w.reduce((acc, wi, i) => acc + n[i] * wi, 0)
  sum += Math.floor((n[8] * 5) / 10)
  return (10 - (sum % 10)) % 10 === n[9]
}

/** 금액 입력: 숫자만, 천 단위 콤마 */
export function formatAmountInput(s: string) {
  const d = digitsOnly(s).replace(/^0+(?=\d)/, '').slice(0, 13)
  return d ? Number(d).toLocaleString('ko-KR') : ''
}

export const won = (n: number | undefined) => `${Math.round(n ?? 0).toLocaleString('ko-KR')}원`

export type ClientInput = Omit<Client, 'id' | 'createdAt' | 'updatedAt' | 'contractChecks'>

function requireDb() {
  const db = getDb()
  if (!db) throw new Error('데이터베이스 설정이 없습니다.')
  return db
}

/** undefined 필드 제거 (Firestore 는 undefined 저장 불가) */
function clean<T extends object>(o: T): Partial<T> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== '')) as Partial<T>
}

export async function createClient(uid: string, input: ClientInput): Promise<string> {
  const db = requireDb()
  const ref = doc(collection(db, paths.clients(uid)))
  await setDoc(ref, {
    ...clean(input),
    contractChecks: {},
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  })
  return ref.id
}

/** 수정: 비운 선택 항목은 필드를 지우도록 null 대신 전체 덮어쓰기(체크 상태는 유지) */
export async function updateClient(uid: string, id: string, input: ClientInput, prev: Client) {
  const db = requireDb()
  await setDoc(doc(db, paths.clients(uid), id), {
    ...clean(input),
    contractChecks: prev.contractChecks ?? {},
    createdAt: prev.createdAt ?? serverTimestamp(),
    updatedAt: serverTimestamp(),
  })
}

export async function setClientStatus(uid: string, id: string, status: ClientStatus) {
  const db = requireDb()
  await updateDoc(doc(db, paths.clients(uid), id), { status, updatedAt: serverTimestamp() })
}

export async function setContractCheck(uid: string, id: string, checkId: string, value: boolean) {
  const db = requireDb()
  await updateDoc(doc(db, paths.clients(uid), id), {
    [`contractChecks.${checkId}`]: value,
    updatedAt: serverTimestamp(),
  })
}

/** 완전 삭제: 거래처 + 해당 거래처의 월별 청구 기록 */
export async function deleteClientPermanently(uid: string, id: string) {
  const db = requireDb()
  const billings = await getDocs(query(collection(db, paths.billings(uid)), where('clientId', '==', id)))
  const batch = writeBatch(db)
  billings.forEach((b) => batch.delete(b.ref))
  batch.delete(doc(db, paths.clients(uid), id))
  await batch.commit()
}

