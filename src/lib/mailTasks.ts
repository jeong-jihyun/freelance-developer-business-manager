/**
 * 메일 요청 정리 저장 (users/{uid}/mailTasks) — 정리 결과만 저장하고 메일 원문은 저장하지 않습니다.
 */
import { collection, deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore'
import { getDb } from './firebase'
import { MAIL_DOC_MAX, MAIL_DOCS_MAX, MAIL_SUMMARY_MAX, MAIL_TITLE_MAX, maskSensitive } from './mailExtract'
import { paths, type MailTask } from './schema'

export type MailTaskInput = {
  clientId?: string
  clientName?: string
  title: string
  summary: string
  due?: string
  docs: { title: string; done: boolean }[]
}

function requireDb() {
  const db = getDb()
  if (!db) throw new Error('데이터베이스 설정이 없습니다.')
  return db
}

export function validateMailTask(t: MailTaskInput): Partial<Record<'title' | 'summary' | 'due' | 'docs', string>> {
  const out: Partial<Record<'title' | 'summary' | 'due' | 'docs', string>> = {}
  const title = t.title.trim()
  if (!title) out.title = '요청 제목을 입력해 주세요.'
  else if (title.length > MAIL_TITLE_MAX) out.title = `${MAIL_TITLE_MAX}자 이내로 입력해 주세요.`
  if (t.summary.length > MAIL_SUMMARY_MAX) out.summary = `${MAIL_SUMMARY_MAX}자 이내로 입력해 주세요.`
  if (t.due && (!/^\d{4}-\d{2}-\d{2}$/.test(t.due) || Number.isNaN(new Date(t.due).getTime())))
    out.due = '마감일을 확인해 주세요.'
  if (t.docs.length > MAIL_DOCS_MAX) out.docs = `서류는 ${MAIL_DOCS_MAX}개까지 입력할 수 있습니다.`
  else if (t.docs.some((d) => d.title.trim().length > MAIL_DOC_MAX)) out.docs = `서류 이름은 ${MAIL_DOC_MAX}자 이내로 입력해 주세요.`
  return out
}

/** 저장 직전에도 민감정보를 한 번 더 가립니다 */
function toData(t: MailTaskInput) {
  const data: Record<string, unknown> = {
    title: maskSensitive(t.title.trim()),
    summary: maskSensitive(t.summary.trim()),
    docs: t.docs
      .map((d) => ({ title: maskSensitive(d.title.trim()), done: !!d.done }))
      .filter((d) => d.title),
    updatedAt: serverTimestamp(),
  }
  if (t.due) data.due = t.due
  if (t.clientId) {
    data.clientId = t.clientId
    data.clientName = t.clientName ?? ''
  }
  return data
}

export async function saveMailTask(uid: string, input: MailTaskInput, existing?: MailTask) {
  const db = requireDb()
  const ref = existing ? doc(db, paths.mailTasks(uid), existing.id) : doc(collection(db, paths.mailTasks(uid)))
  await setDoc(ref, {
    ...toData(input),
    done: existing?.done ?? false,
    createdAt: existing?.createdAt ?? serverTimestamp(),
  })
  return ref.id
}

export async function setMailDocDone(uid: string, task: MailTask, index: number, done: boolean) {
  const docs = task.docs.map((d, i) => (i === index ? { ...d, done } : d))
  await updateDoc(doc(requireDb(), paths.mailTasks(uid), task.id), { docs, updatedAt: serverTimestamp() })
}

export async function setMailTaskDone(uid: string, id: string, done: boolean) {
  await updateDoc(doc(requireDb(), paths.mailTasks(uid), id), { done, updatedAt: serverTimestamp() })
}

export async function deleteMailTask(uid: string, id: string) {
  await deleteDoc(doc(requireDb(), paths.mailTasks(uid), id))
}

export const mailProgress = (t: Pick<MailTask, 'docs'>) => ({
  done: t.docs.filter((d) => d.done).length,
  total: t.docs.length,
})

/** 진행 중 먼저, 마감 빠른 순 (마감 없음은 뒤) */
export const sortMailTasks = (list: MailTask[]) =>
  [...list].sort(
    (a, b) => Number(a.done) - Number(b.done) || (a.due ?? '9999').localeCompare(b.due ?? '9999') || a.title.localeCompare(b.title),
  )
