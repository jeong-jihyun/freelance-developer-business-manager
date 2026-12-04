import { doc, serverTimestamp, setDoc } from 'firebase/firestore'
import { Card } from '../../components/ui'
import { useToast } from '../../components/ui/Toast'
import { describeFirebaseError, useDocData } from '../../lib/db'
import { getDb } from '../../lib/firebase'
import { paths, type StartChecklist as StartChecklistDoc } from '../../lib/schema'
import { START_CHECK_ITEMS } from '../../lib/startChecklist'
import homeStyles from '../home/home.module.css'
import styles from './schedule.module.css'

/** 사업 시작 체크리스트 (FR-003): 완료 건수/전체 건수, 모두 완료하면 접힌 상태로 표시 */
export default function StartChecklist({ uid }: { uid: string }) {
  const toast = useToast()
  const { data, loading } = useDocData<StartChecklistDoc>(paths.startChecklist(uid))
  const checks = data?.checks ?? {}
  const done = START_CHECK_ITEMS.filter((i) => checks[i.id]).length
  const total = START_CHECK_ITEMS.length
  const allDone = done === total

  async function toggle(id: string, v: boolean) {
    const db = getDb()
    if (!db) return
    try {
      await setDoc(
        doc(db, paths.startChecklist(uid)),
        { checks: { [id]: v }, updatedAt: serverTimestamp() },
        { merge: true },
      )
    } catch (e) {
      toast.show(describeFirebaseError(e), 'error')
    }
  }

  if (loading) return null

  return (
    <Card>
      <details open={!allDone}>
        <summary className={styles.summary}>
          <h2 style={{ margin: 0, font: 'var(--font-section)', color: 'var(--color-brand-900)' }}>
            사업 시작 체크리스트
          </h2>
          <span className={homeStyles.progressText}>
            {allDone ? '모두 완료 ✓' : `${done}/${total}`}
          </span>
        </summary>
        <div className={homeStyles.progressRow} style={{ marginTop: 10 }}>
          <div
            className={homeStyles.progressBar}
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={total}
            aria-valuenow={done}
            aria-label="사업 시작 체크 진행률"
          >
            <div className={homeStyles.progressFill} style={{ width: `${Math.round((done / total) * 100)}%` }} />
          </div>
        </div>
        <ul className={homeStyles.checkList}>
          {START_CHECK_ITEMS.map((item) => {
            const on = !!checks[item.id]
            return (
              <li key={item.id} className={`${homeStyles.checkRow} ${on ? homeStyles.checked : ''}`}>
                <label className={homeStyles.checkLabel}>
                  <input
                    type="checkbox"
                    className={homeStyles.checkbox}
                    checked={on}
                    onChange={(e) => void toggle(item.id, e.target.checked)}
                  />
                  <span>
                    <span className={homeStyles.checkTitle}>{item.title}</span>
                    <div className={homeStyles.checkHint}>{item.hint}</div>
                  </span>
                </label>
              </li>
            )
          })}
        </ul>
        <p style={{ margin: '8px 0 0', fontSize: 11.5, color: 'var(--color-muted)' }}>
          일반적인 준비 항목입니다. 과세유형·보험 등 개인별 조건은 국세청·공단 또는 전문가에게 확인하세요.
        </p>
      </details>
    </Card>
  )
}
