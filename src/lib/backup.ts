/**
 * 데이터 백업·복원·삭제 (FR-009, FR-011)
 * 백업 파일: JSON { format, formatVersion, schemaVersion, exportedAt, profile, collections, meta }
 * 생성·수정 시각(createdAt/updatedAt/lastLoginAt)은 파일에 넣지 않고, 복원할 때 새로 기록합니다.
 */
import { collection, deleteField, doc, getDoc, getDocs, serverTimestamp, writeBatch, type DocumentData } from 'firebase/firestore'
import { getDb } from './firebase'
import { SCHEMA_VERSION, paths } from './schema'

export const BACKUP_FORMAT = 'devbiz-backup'
export const BACKUP_FORMAT_VERSION = 1
export const BACKUP_MAX_BYTES = 20 * 1024 * 1024
const BATCH = 400

/** 백업 대상 컬렉션 (users/{uid}/…) */
export const BACKUP_COLLECTIONS = [
  'clients',
  'billings',
  'expenses',
  'incomes',
  'mailTasks',
  'events',
  'monthlyTasks',
] as const
export type BackupCollection = (typeof BACKUP_COLLECTIONS)[number]

export const COLLECTION_LABEL: Record<BackupCollection, string> = {
  clients: '거래처',
  billings: '월별 청구',
  expenses: '경비',
  incomes: '기타 매출',
  mailTasks: '메일 요청',
  events: '내 일정',
  monthlyTasks: '월간 체크',
}

/** users/{uid}/meta/… 중 백업 대상 (healthcheck 제외) */
export const BACKUP_META = ['settings', 'startChecklist', 'taxCalc'] as const
export type BackupMeta = (typeof BACKUP_META)[number]

const PROFILE_FIELDS = ['businessType', 'businessName', 'startDate'] as const
const STAMP_FIELDS = new Set(['createdAt', 'updatedAt', 'lastLoginAt', 'checkedAt'])

type Row = Record<string, unknown> & { id: string }

export type BackupFile = {
  format: typeof BACKUP_FORMAT
  formatVersion: number
  schemaVersion: number
  exportedAt: string
  profile: Record<string, unknown>
  collections: Record<BackupCollection, Row[]>
  meta: Partial<Record<BackupMeta, Record<string, unknown>>>
}

function requireDb() {
  const db = getDb()
  if (!db) throw new Error('데이터베이스 설정이 없습니다.')
  return db
}

/** Firestore 값 → JSON 값 (시각 필드 제거) */
function plain(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(plain)
  if (v && typeof v === 'object') {
    if ('toMillis' in v) return undefined
    const out: Record<string, unknown> = {}
    for (const [k, x] of Object.entries(v)) {
      if (STAMP_FIELDS.has(k)) continue
      const p = plain(x)
      if (p !== undefined) out[k] = p
    }
    return out
  }
  return v
}

export async function exportBackup(uid: string): Promise<BackupFile> {
  const db = requireDb()
  const collections = {} as Record<BackupCollection, Row[]>
  for (const c of BACKUP_COLLECTIONS) {
    const snap = await getDocs(collection(db, `${paths.user(uid)}/${c}`))
    collections[c] = snap.docs
      .map((d) => ({ ...(plain(d.data()) as Record<string, unknown>), id: d.id }))
      .sort((a, b) => a.id.localeCompare(b.id))
  }
  const meta: BackupFile['meta'] = {}
  for (const m of BACKUP_META) {
    const s = await getDoc(doc(db, `${paths.meta(uid)}/${m}`))
    if (s.exists()) meta[m] = plain(s.data()) as Record<string, unknown>
  }
  const p = await getDoc(doc(db, paths.user(uid)))
  const profileData = (p.exists() ? p.data() : {}) as DocumentData
  const profile: Record<string, unknown> = {}
  for (const k of PROFILE_FIELDS) if (profileData[k] !== undefined) profile[k] = profileData[k]
  return {
    format: BACKUP_FORMAT,
    formatVersion: BACKUP_FORMAT_VERSION,
    schemaVersion: SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    profile,
    collections,
    meta,
  }
}

export const countBackup = (b: Pick<BackupFile, 'collections'>) =>
  BACKUP_COLLECTIONS.map((c) => ({ key: c, label: COLLECTION_LABEL[c], count: b.collections[c]?.length ?? 0 }))

/* ---------- 검사 ---------- */

export class BackupError extends Error {}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const isStr = (v: unknown, max = 2000) => typeof v === 'string' && v.length <= max
const isYmd = (v: unknown) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)
const isYm = (v: unknown) => typeof v === 'string' && /^\d{4}-\d{2}$/.test(v)
const isAmount = (v: unknown, allowZero = false) =>
  typeof v === 'number' && Number.isFinite(v) && (allowZero ? v >= 0 : v > 0) && v <= 1e11
const ID_RE = /^[A-Za-z0-9_-]{1,128}$/

/** 컬렉션별 최소 필수값 검사 — 문제 있으면 사람이 읽을 이유를 반환 */
const ROW_CHECK: Record<BackupCollection, (r: Record<string, unknown>) => string | null> = {
  clients: (r) =>
    !isStr(r.name, 200) || !r.name
      ? '업체명 없음'
      : !['review', 'active', 'ended'].includes(r.status as string)
        ? '상태 값 오류'
        : null,
  billings: (r) =>
    !isStr(r.clientId, 128) || !isYm(r.ym) || !isAmount(r.supplyAmount, true) ? '청구 값 오류' : null,
  expenses: (r) => (!isYmd(r.date) || !isStr(r.name, 200) || !isAmount(r.amount) ? '경비 값 오류' : null),
  incomes: (r) => (!isYmd(r.date) || !isStr(r.name, 200) || !isAmount(r.amount) ? '매출 값 오류' : null),
  mailTasks: (r) => (!isStr(r.title, 200) || !Array.isArray(r.docs) ? '메일 요청 값 오류' : null),
  events: (r) => (!isStr(r.title, 200) || !isYmd(r.date) ? '일정 값 오류' : null),
  monthlyTasks: (r) => (!isObj(r.checks) ? '체크 값 오류' : null),
}

export type ParsedBackup = { file: BackupFile; problems: string[] }

/** 파일 내용 검사. 형식이 다르면 BackupError, 일부 행만 문제면 그 행을 빼고 problems 에 기록 */
export function parseBackup(text: string): ParsedBackup {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    throw new BackupError('JSON 형식이 아닙니다. 이 앱에서 내려받은 백업 파일인지 확인해 주세요.')
  }
  if (!isObj(raw) || raw.format !== BACKUP_FORMAT)
    throw new BackupError('DevBiz Manager 백업 파일이 아닙니다.')
  if (typeof raw.formatVersion !== 'number' || raw.formatVersion > BACKUP_FORMAT_VERSION)
    throw new BackupError('더 새로운 버전의 앱에서 만든 백업입니다. 앱을 새로고침한 뒤 다시 시도해 주세요.')
  if (typeof raw.schemaVersion !== 'number' || raw.schemaVersion > SCHEMA_VERSION)
    throw new BackupError('지원하지 않는 데이터 버전입니다.')
  if (!isObj(raw.collections)) throw new BackupError('백업 파일에 데이터 목록이 없습니다.')

  const problems: string[] = []
  const collections = {} as Record<BackupCollection, Row[]>
  for (const c of BACKUP_COLLECTIONS) {
    const list = raw.collections[c]
    collections[c] = []
    if (list === undefined) continue
    if (!Array.isArray(list)) throw new BackupError(`${COLLECTION_LABEL[c]} 목록 형식이 잘못되었습니다.`)
    const seen = new Set<string>()
    list.forEach((r, i) => {
      if (!isObj(r) || typeof r.id !== 'string' || !ID_RE.test(r.id) || seen.has(r.id)) {
        problems.push(`${COLLECTION_LABEL[c]} ${i + 1}번째: 식별자 오류`)
        return
      }
      const why = ROW_CHECK[c](r)
      if (why) {
        problems.push(`${COLLECTION_LABEL[c]} ${i + 1}번째: ${why}`)
        return
      }
      seen.add(r.id)
      collections[c].push(plain(r) as Row)
    })
  }
  const meta: BackupFile['meta'] = {}
  if (isObj(raw.meta)) for (const m of BACKUP_META) if (isObj(raw.meta[m])) meta[m] = plain(raw.meta[m]) as Record<string, unknown>
  const profile: Record<string, unknown> = {}
  if (isObj(raw.profile)) {
    const p = raw.profile
    if (p.businessType === 'freelancer' || p.businessType === 'sole_proprietor') profile.businessType = p.businessType
    if (isStr(p.businessName, 100)) profile.businessName = p.businessName
    if (isYmd(p.startDate)) profile.startDate = p.startDate
  }
  return {
    file: {
      format: BACKUP_FORMAT,
      formatVersion: raw.formatVersion,
      schemaVersion: raw.schemaVersion,
      exportedAt: isStr(raw.exportedAt, 40) ? (raw.exportedAt as string) : '',
      profile,
      collections,
      meta,
    },
    problems,
  }
}

/* ---------- 쓰기·삭제 ---------- */

type Op = { kind: 'set' | 'delete'; path: string; data?: DocumentData; merge?: boolean }

async function commitOps(ops: Op[], onProgress?: (done: number, total: number) => void) {
  const db = requireDb()
  for (let i = 0; i < ops.length; i += BATCH) {
    const batch = writeBatch(db)
    for (const op of ops.slice(i, i + BATCH)) {
      const ref = doc(db, op.path)
      if (op.kind === 'delete') batch.delete(ref)
      else batch.set(ref, op.data ?? {}, op.merge ? { merge: true } : {})
    }
    await batch.commit()
    onProgress?.(Math.min(i + BATCH, ops.length), ops.length)
  }
}

/** 내 하위 데이터 문서 경로 전체 (백업 대상 + meta 전부) */
async function allDataPaths(uid: string) {
  const db = requireDb()
  const out: string[] = []
  for (const c of [...BACKUP_COLLECTIONS, 'meta']) {
    const snap = await getDocs(collection(db, `${paths.user(uid)}/${c}`))
    snap.docs.forEach((d) => out.push(`${paths.user(uid)}/${c}/${d.id}`))
  }
  return out
}

export type RestoreMode = 'merge' | 'overwrite'

/**
 * 복원
 * - merge: 기존 데이터 유지, 백업의 항목은 추가하거나 같은 id 를 백업 내용으로 교체
 * - overwrite: 하위 데이터를 모두 지운 뒤 백업으로 교체 (프로필 문서는 유지하고 사업 정보만 교체)
 */
export async function restoreBackup(
  uid: string,
  file: BackupFile,
  mode: RestoreMode,
  onProgress?: (done: number, total: number) => void,
) {
  const ops: Op[] = []
  if (mode === 'overwrite') for (const path of await allDataPaths(uid)) ops.push({ kind: 'delete', path })
  const now = serverTimestamp()
  for (const c of BACKUP_COLLECTIONS) {
    for (const { id, ...data } of file.collections[c]) {
      ops.push({ kind: 'set', path: `${paths.user(uid)}/${c}/${id}`, data: { ...data, createdAt: now, updatedAt: now } })
    }
  }
  for (const m of BACKUP_META) {
    const data = file.meta[m]
    if (data) ops.push({ kind: 'set', path: `${paths.meta(uid)}/${m}`, data: { ...data, updatedAt: now } })
  }
  const profile: DocumentData = { schemaVersion: SCHEMA_VERSION, ...file.profile, updatedAt: now }
  if (mode === 'overwrite') for (const k of PROFILE_FIELDS) if (!(k in file.profile)) profile[k] = deleteField()
  ops.push({ kind: 'set', path: paths.user(uid), data: profile, merge: true })
  await commitOps(ops, onProgress)
  return ops.filter((o) => o.kind === 'set').length - 1
}

/** 내 데이터 전체 삭제 (withProfile: 프로필 문서까지 — 계정 탈퇴용) */
export async function deleteAllData(uid: string, withProfile: boolean, onProgress?: (done: number, total: number) => void) {
  const ops: Op[] = (await allDataPaths(uid)).map((path) => ({ kind: 'delete' as const, path }))
  if (withProfile) ops.push({ kind: 'delete', path: paths.user(uid) })
  await commitOps(ops, onProgress)
  return ops.length
}

export function backupFileName(d = new Date()) {
  const p = (n: number) => String(n).padStart(2, '0')
  return `devbiz-backup-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}.json`
}
