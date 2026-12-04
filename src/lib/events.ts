import { collection, deleteDoc, doc, serverTimestamp, setDoc } from 'firebase/firestore'
import { getDb } from './firebase'
import { paths, type CalendarEvent } from './schema'

export const EVENT_TITLE_MAX = 60
export const EVENT_MEMO_MAX = 300

export type EventInput = { title: string; date: string; memo?: string }

function requireDb() {
  const db = getDb()
  if (!db) throw new Error('데이터베이스 설정이 없습니다.')
  return db
}

/** 기능정의서 3. 일정: 제목 필수, 날짜 형식 유효 */
export function validateEvent(e: EventInput): Partial<Record<keyof EventInput, string>> {
  const out: Partial<Record<keyof EventInput, string>> = {}
  const t = e.title.trim()
  if (!t) out.title = '일정 제목을 입력해 주세요.'
  else if (t.length > EVENT_TITLE_MAX) out.title = `${EVENT_TITLE_MAX}자 이내로 입력해 주세요.`
  if (!/^\d{4}-\d{2}-\d{2}$/.test(e.date) || Number.isNaN(new Date(e.date).getTime())) out.date = '날짜를 확인해 주세요.'
  if ((e.memo ?? '').length > EVENT_MEMO_MAX) out.memo = `메모는 ${EVENT_MEMO_MAX}자 이내로 입력해 주세요.`
  return out
}

export async function saveEvent(uid: string, input: EventInput, existing?: CalendarEvent) {
  const db = requireDb()
  const ref = existing ? doc(db, paths.events(uid), existing.id) : doc(collection(db, paths.events(uid)))
  const data: Record<string, unknown> = {
    title: input.title.trim(),
    date: input.date,
    type: 'custom',
    updatedAt: serverTimestamp(),
    createdAt: existing?.createdAt ?? serverTimestamp(),
  }
  if (input.memo?.trim()) data.memo = input.memo.trim()
  await setDoc(ref, data)
  return ref.id
}

export async function deleteEvent(uid: string, id: string) {
  await deleteDoc(doc(requireDb(), paths.events(uid), id))
}
