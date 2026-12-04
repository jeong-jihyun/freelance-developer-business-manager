import {
  collection,
  doc,
  getDoc,
  getDocFromServer,
  onSnapshot,
  query,
  where,
  serverTimestamp,
  setDoc,
  type DocumentData,
} from 'firebase/firestore'
import { useEffect, useState } from 'react'
import { getDb } from './firebase'
import { SCHEMA_VERSION, paths } from './schema'

export class DbUnavailableError extends Error {
  constructor() {
    super('데이터베이스 설정이 없습니다.')
  }
}

function requireDb() {
  const db = getDb()
  if (!db) throw new DbUnavailableError()
  return db
}

/** 로그인 시 사용자 프로필 문서를 만들거나 마지막 로그인 시각을 갱신합니다. */
export async function ensureUserProfile(user: {
  uid: string
  email: string | null
  displayName: string | null
}) {
  const db = requireDb()
  const ref = doc(db, paths.user(user.uid))
  const data: DocumentData = {
    schemaVersion: SCHEMA_VERSION,
    email: user.email,
    displayName: user.displayName,
    lastLoginAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }
  // createdAt 은 최초 1회만 기록. merge 로 기존 사업자 정보는 유지
  const existing = await getDoc(ref).catch(() => null)
  if (!existing?.exists()) data.createdAt = serverTimestamp()
  await setDoc(ref, data, { merge: true })
}

export type StorageCheckResult = { ok: true; ms: number } | { ok: false; message: string }

/** 저장 테스트: 서버에 쓰고 서버에서 다시 읽어 왕복을 확인합니다. */
export async function runStorageCheck(uid: string): Promise<StorageCheckResult> {
  const started = performance.now()
  try {
    const db = requireDb()
    const ref = doc(collection(db, paths.meta(uid)), 'healthcheck')
    const token = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    await setDoc(ref, { token, checkedAt: serverTimestamp() })
    const snap = await getDocFromServer(ref)
    if (snap.get('token') !== token) return { ok: false, message: '저장한 값과 읽은 값이 다릅니다.' }
    return { ok: true, ms: Math.round(performance.now() - started) }
  } catch (e) {
    return { ok: false, message: describeFirebaseError(e) }
  }
}

/** Firebase 오류를 사용자용 한국어 문구로 변환 (원인 + 해결 행동) */
export function describeFirebaseError(e: unknown): string {
  const code = typeof e === 'object' && e && 'code' in e ? String((e as { code: unknown }).code) : ''
  switch (code) {
    case 'permission-denied':
      return '권한이 없습니다. 보안 규칙이 적용되었는지 확인해 주세요.'
    case 'unavailable':
      return '서버에 연결할 수 없습니다. 네트워크 상태를 확인해 주세요.'
    case 'unauthenticated':
      return '로그인이 만료되었습니다. 다시 로그인해 주세요.'
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return '로그인 창이 닫혔습니다. 다시 시도해 주세요.'
    case 'auth/unauthorized-domain':
      return '이 주소는 로그인 허용 도메인에 등록되어 있지 않습니다.'
    case 'auth/operation-not-allowed':
      return 'Google 로그인이 아직 켜져 있지 않습니다.'
    case 'auth/network-request-failed':
      return '네트워크 오류입니다. 연결 상태를 확인해 주세요.'
    default:
      if (e instanceof DbUnavailableError) return e.message
      return code ? `오류가 발생했습니다. (${code})` : '알 수 없는 오류가 발생했습니다.'
  }
}

/** 문서 실시간 구독 훅. path 가 null 이면 구독하지 않습니다. */
export function useDocData<T>(path: string | null) {
  const [state, setState] = useState<{ path: string | null; data: T | null; error: string | null }>({
    path: null,
    data: null,
    error: null,
  })
  useEffect(() => {
    const db = getDb()
    if (!path || !db) return
    return onSnapshot(
      doc(db, path),
      (snap) => setState({ path, data: (snap.exists() ? snap.data() : null) as T | null, error: null }),
      (err) => setState({ path, data: null, error: describeFirebaseError(err) }),
    )
  }, [path])
  const current = state.path === path
  return {
    data: current ? state.data : null,
    error: current ? state.error : null,
    loading: !!path && !!getDb() && !current,
  }
}

/** 컬렉션 실시간 구독 훅. 각 항목에 문서 id 를 포함합니다. */
export function useCollectionData<T extends { id: string }>(path: string | null) {
  const [state, setState] = useState<{ path: string | null; data: T[]; error: string | null }>({
    path: null,
    data: [],
    error: null,
  })
  useEffect(() => {
    const db = getDb()
    if (!path || !db) return
    return onSnapshot(
      collection(db, path),
      (snap) =>
        setState({
          path,
          data: snap.docs.map((d) => ({ ...(d.data() as Omit<T, 'id'>), id: d.id }) as T),
          error: null,
        }),
      (err) => setState({ path, data: [], error: describeFirebaseError(err) }),
    )
  }, [path])
  const current = state.path === path
  return {
    data: current ? state.data : ([] as T[]),
    error: current ? state.error : null,
    loading: !!path && !!getDb() && !current,
  }
}

/**
 * 연도 단위 컬렉션 구독 (date: 'YYYY-MM-DD' 필드 범위 조회)
 * 장부처럼 데이터가 쌓이는 컬렉션은 선택한 연도만 불러옵니다.
 */
export function useYearCollection<T extends { id: string }>(path: string | null, year: number) {
  const key = path ? `${path}#${year}` : null
  const [state, setState] = useState<{ key: string | null; data: T[]; error: string | null }>({
    key: null,
    data: [],
    error: null,
  })
  useEffect(() => {
    const db = getDb()
    if (!path || !key || !db) return
    const q = query(collection(db, path), where('date', '>=', `${year}-01-01`), where('date', '<=', `${year}-12-31`))
    return onSnapshot(
      q,
      (snap) =>
        setState({
          key,
          data: snap.docs.map((d) => ({ ...(d.data() as Omit<T, 'id'>), id: d.id }) as T),
          error: null,
        }),
      (err) => setState({ key, data: [], error: describeFirebaseError(err) }),
    )
  }, [path, key, year])
  const current = state.key === key
  return {
    data: current ? state.data : ([] as T[]),
    error: current ? state.error : null,
    loading: !!key && !!getDb() && !current,
  }
}
