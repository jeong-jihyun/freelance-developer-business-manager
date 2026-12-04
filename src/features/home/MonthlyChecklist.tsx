import { arrayRemove, arrayUnion, doc, serverTimestamp, setDoc } from 'firebase/firestore'
import { useState, type FormEvent } from 'react'
import { Card } from '../../components/ui'
import { Button, TextField } from '../../components/ui/form'
import { useToast } from '../../components/ui/Toast'
import { describeFirebaseError, useDocData } from '../../lib/db'
import { formatYM, type YM } from '../../lib/dates'
import { getDb } from '../../lib/firebase'
import {
  CUSTOM_TASK_MAX,
  CUSTOM_TASK_TITLE_MAX,
  DEFAULT_MONTHLY_TASKS,
  type MonthlyTaskItem,
} from '../../lib/monthlyTasks'
import { paths, type MonthlyTasks, type UserSettings } from '../../lib/schema'
import styles from './home.module.css'

type CustomTask = { id: string; title: string }

function newId() {
  return `c_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
}

/** 월간 반복 업무 체크리스트 (FR-001) — 기본 5개 + 사용자 추가 항목 */
export default function MonthlyChecklist({ uid, ym }: { uid: string; ym: YM }) {
  const toast = useToast()
  const tasksDoc = useDocData<MonthlyTasks>(paths.monthlyTask(uid, ym))
  const settingsDoc = useDocData<UserSettings>(paths.settings(uid))

  const [adding, setAdding] = useState(false)
  const [draft, setDraft] = useState('')
  const [draftError, setDraftError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [pendingRemove, setPendingRemove] = useState<CustomTask | null>(null)

  const custom: CustomTask[] = settingsDoc.data?.customMonthlyTasks ?? []
  const items: MonthlyTaskItem[] = [
    ...DEFAULT_MONTHLY_TASKS,
    ...custom.map((c) => ({ id: c.id, title: c.title, custom: true })),
  ]
  const checks = tasksDoc.data?.checks ?? {}
  const done = items.filter((i) => checks[i.id]).length
  const loading = tasksDoc.loading || settingsDoc.loading

  async function toggle(id: string, value: boolean) {
    const db = getDb()
    if (!db) return
    try {
      // merge: true 는 checks 맵을 키 단위로 병합합니다.
      await setDoc(
        doc(db, paths.monthlyTask(uid, ym)),
        { checks: { [id]: value }, updatedAt: serverTimestamp() },
        { merge: true },
      )
    } catch (e) {
      toast.show(describeFirebaseError(e), 'error')
    }
  }

  function validate(title: string): string | null {
    const t = title.trim()
    if (!t) return '항목 이름을 입력해 주세요.'
    if (t.length > CUSTOM_TASK_TITLE_MAX) return `${CUSTOM_TASK_TITLE_MAX}자 이내로 입력해 주세요.`
    if (items.some((i) => i.title === t)) return '이미 같은 이름의 항목이 있습니다.'
    if (custom.length >= CUSTOM_TASK_MAX) return `직접 추가한 항목은 최대 ${CUSTOM_TASK_MAX}개까지입니다.`
    return null
  }

  async function addTask(e: FormEvent) {
    e.preventDefault()
    const err = validate(draft)
    setDraftError(err)
    if (err) return
    const db = getDb()
    if (!db) return
    setSaving(true)
    try {
      const item: CustomTask = { id: newId(), title: draft.trim() }
      await setDoc(
        doc(db, paths.settings(uid)),
        { customMonthlyTasks: arrayUnion(item), updatedAt: serverTimestamp() },
        { merge: true },
      )
      toast.show(`'${item.title}' 항목을 추가했습니다.`, 'success')
      setDraft('')
      setAdding(false)
    } catch (e) {
      toast.show(describeFirebaseError(e), 'error')
    } finally {
      setSaving(false)
    }
  }

  async function removeTask(item: CustomTask) {
    const db = getDb()
    if (!db) return
    try {
      await setDoc(
        doc(db, paths.settings(uid)),
        { customMonthlyTasks: arrayRemove(item), updatedAt: serverTimestamp() },
        { merge: true },
      )
      toast.show(`'${item.title}' 항목을 삭제했습니다.`)
    } catch (e) {
      toast.show(describeFirebaseError(e), 'error')
    } finally {
      setPendingRemove(null)
    }
  }

  const pct = items.length ? Math.round((done / items.length) * 100) : 0

  return (
    <Card title={`${formatYM(ym)} 할 일`}>
      <div className={styles.progressRow}>
        <div
          className={styles.progressBar}
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={items.length}
          aria-valuenow={done}
          aria-label="이번 달 할 일 진행률"
        >
          <div className={styles.progressFill} style={{ width: `${pct}%` }} />
        </div>
        <span className={styles.progressText}>
          {done}/{items.length}
        </span>
      </div>

      {tasksDoc.error && <div className={styles.errorBox}>{tasksDoc.error}</div>}

      {loading ? (
        <>
          <div className={styles.skeleton} />
          <div className={styles.skeleton} />
          <div className={styles.skeleton} />
        </>
      ) : (
        <ul className={styles.checkList}>
          {items.map((item) => {
            const on = !!checks[item.id]
            return (
              <li key={item.id} className={`${styles.checkRow} ${on ? styles.checked : ''}`}>
                <label className={styles.checkLabel}>
                  <input
                    type="checkbox"
                    className={styles.checkbox}
                    checked={on}
                    onChange={(e) => void toggle(item.id, e.target.checked)}
                  />
                  <span>
                    <span className={styles.checkTitle}>{item.title}</span>
                    {item.custom && <span className={styles.customTag}>내 항목</span>}
                    {item.hint && <div className={styles.checkHint}>{item.hint}</div>}
                  </span>
                </label>
                {item.custom && (
                  <button
                    type="button"
                    className={styles.removeBtn}
                    aria-label={`${item.title} 항목 삭제`}
                    onClick={() => setPendingRemove({ id: item.id, title: item.title })}
                  >
                    ×
                  </button>
                )}
              </li>
            )
          })}
        </ul>
      )}

      {pendingRemove && (
        <div className={styles.confirmBox} role="alertdialog" aria-label="항목 삭제 확인">
          '{pendingRemove.title}' 항목을 삭제할까요? 모든 달의 목록에서 사라집니다.
          <div className={styles.confirmActions}>
            <Button variant="ghost" onClick={() => setPendingRemove(null)}>
              취소
            </Button>
            <Button variant="danger" onClick={() => void removeTask(pendingRemove)}>
              삭제
            </Button>
          </div>
        </div>
      )}

      {adding ? (
        <form className={styles.addForm} onSubmit={addTask} noValidate>
          <TextField
            label="추가할 항목"
            placeholder="예: 클라우드 요금 영수증 저장"
            value={draft}
            maxLength={CUSTOM_TASK_TITLE_MAX}
            autoFocus
            error={draftError}
            onChange={(e) => {
              setDraft(e.target.value)
              if (draftError) setDraftError(null)
            }}
          />
          <div className={styles.confirmActions}>
            <Button
              variant="ghost"
              onClick={() => {
                setAdding(false)
                setDraft('')
                setDraftError(null)
              }}
            >
              취소
            </Button>
            <Button type="submit" loading={saving}>
              추가
            </Button>
          </div>
        </form>
      ) : (
        <Button
          variant="secondary"
          block
          style={{ marginTop: 12 }}
          onClick={() => setAdding(true)}
          disabled={custom.length >= CUSTOM_TASK_MAX}
        >
          + 매달 반복할 항목 추가
        </Button>
      )}
    </Card>
  )
}
