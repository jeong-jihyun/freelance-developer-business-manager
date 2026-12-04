import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronRightIcon, MailIcon } from '../components/icons'
import { Card, CardGrid, EmptyState, PageHeader, StatusChip } from '../components/ui'
import { Button, TextField } from '../components/ui/form'
import { useToast } from '../components/ui/Toast'
import { useAuth } from '../features/auth/AuthProvider'
import { useClients } from '../features/clients/ClientsContext'
import homeStyles from '../features/home/home.module.css'
import ledgerStyles from '../features/ledger/ledger.module.css'
import styles from '../features/more/more.module.css'
import { describeFirebaseError, useCollectionData } from '../lib/db'
import { daysUntil, formatDday, formatShortDate } from '../lib/dates'
import {
  MAIL_BODY_MAX,
  MAIL_DOC_MAX,
  MAIL_DOCS_MAX,
  MAIL_SUMMARY_MAX,
  MAIL_TITLE_MAX,
  extractMail,
  type DueCandidate,
} from '../lib/mailExtract'
import {
  deleteMailTask,
  mailProgress,
  saveMailTask,
  setMailDocDone,
  setMailTaskDone,
  sortMailTasks,
  validateMailTask,
} from '../lib/mailTasks'
import { paths, type MailTask } from '../lib/schema'

type Draft = {
  editing?: MailTask
  clientId: string
  title: string
  summary: string
  due: string
  docs: { key: number; title: string; done: boolean }[]
  candidates: DueCandidate[]
  sensitive: string[]
}

type Filter = 'open' | 'done' | 'all'

let docKey = 0
const nextKey = () => ++docKey

/** UI-06 메일 자료 정리 (FR-007): 붙여넣기 → 규칙 정리 → 확인·수정 → 저장 (원문은 저장하지 않음) */
export default function MailPage() {
  const { user } = useAuth()
  const uid = user?.uid ?? ''
  const toast = useToast()
  const { clients } = useClients()
  const tasks = useCollectionData<MailTask>(uid ? paths.mailTasks(uid) : null)
  const [today] = useState(() => new Date())

  const [clientId, setClientId] = useState('')
  const [body, setBody] = useState('')
  const [bodyError, setBodyError] = useState<string | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [errors, setErrors] = useState<Record<string, string | undefined>>({})
  const [saving, setSaving] = useState(false)
  const [filter, setFilter] = useState<Filter>('open')
  const [pendingDelete, setPendingDelete] = useState<string | null>(null)

  const clientOptions = useMemo(
    () => clients.filter((c) => c.status !== 'ended').sort((a, b) => a.name.localeCompare(b.name, 'ko')),
    [clients],
  )
  const sorted = useMemo(() => sortMailTasks(tasks.data), [tasks.data])
  const shown = sorted.filter((t) => (filter === 'all' ? true : filter === 'done' ? t.done : !t.done))
  const openCount = tasks.data.filter((t) => !t.done).length

  function analyze() {
    if (!body.trim()) {
      setBodyError('메일 본문을 입력해 주세요.')
      return
    }
    const r = extractMail(body, today)
    setErrors({})
    setDraft({
      clientId,
      title: r.title,
      summary: r.summary,
      due: r.due ?? '',
      docs: r.docs.map((t) => ({ key: nextKey(), title: t, done: false })),
      candidates: r.dueCandidates.slice(0, 4),
      sensitive: r.sensitive,
    })
  }

  function edit(t: MailTask) {
    setErrors({})
    setDraft({
      editing: t,
      clientId: t.clientId ?? '',
      title: t.title,
      summary: t.summary,
      due: t.due ?? '',
      docs: t.docs.map((d) => ({ key: nextKey(), title: d.title, done: d.done })),
      candidates: [],
      sensitive: [],
    })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const patch = (p: Partial<Draft>) => setDraft((d) => (d ? { ...d, ...p } : d))

  async function save() {
    if (!draft) return
    const client = clients.find((c) => c.id === draft.clientId)
    const input = {
      clientId: client?.id,
      clientName: client?.name,
      title: draft.title,
      summary: draft.summary,
      due: draft.due || undefined,
      docs: draft.docs.filter((d) => d.title.trim()).map(({ title, done }) => ({ title, done })),
    }
    const errs = validateMailTask(input)
    setErrors(errs)
    if (Object.keys(errs).length) return
    setSaving(true)
    try {
      await saveMailTask(uid, input, draft.editing)
      toast.show(draft.editing ? '요청을 수정했습니다.' : `'${input.title.trim()}' 요청을 저장했습니다.`, 'success')
      setDraft(null)
      if (!draft.editing) {
        setBody('')
        setClientId('')
      }
      setFilter('open')
    } catch (e) {
      toast.show(describeFirebaseError(e), 'error')
    } finally {
      setSaving(false)
    }
  }

  async function run(p: Promise<unknown>, ok?: string) {
    try {
      await p
      if (ok) toast.show(ok)
    } catch (e) {
      toast.show(describeFirebaseError(e), 'error')
    }
  }

  return (
    <>
      <Link to="/more" className={styles.back}>
        <ChevronRightIcon size={18} style={{ transform: 'rotate(180deg)' }} />
        더보기
      </Link>
      <PageHeader
        eyebrow="UI-06 · 메일 정리"
        title="메일 자료 정리"
        description="받은 메일을 붙여넣으면 요청 내용·마감일·필요 서류를 체크리스트로 정리합니다."
      />

      <CardGrid>
        {!draft ? (
          <Card title="메일 붙여넣기">
            <div className={ledgerStyles.field}>
              <label className={ledgerStyles.label} htmlFor="mail-client">
                거래처 (선택)
              </label>
              <select
                id="mail-client"
                className={ledgerStyles.select}
                value={clientId}
                onChange={(e) => setClientId(e.target.value)}
              >
                <option value="">선택 안 함</option>
                {clientOptions.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div className={ledgerStyles.field}>
              <label className={ledgerStyles.label} htmlFor="mail-body">
                메일 본문 *
              </label>
              <textarea
                id="mail-body"
                className={`${ledgerStyles.textarea} ${styles.body}`}
                value={body}
                maxLength={MAIL_BODY_MAX}
                placeholder="받은 메일의 제목과 본문을 그대로 붙여넣으세요."
                aria-invalid={bodyError ? true : undefined}
                aria-describedby={bodyError ? 'mail-body-err' : undefined}
                onChange={(e) => {
                  setBody(e.target.value)
                  setBodyError(null)
                }}
              />
              {bodyError && (
                <div id="mail-body-err" role="alert" style={{ marginTop: 6, fontSize: 13, color: 'var(--color-danger)' }}>
                  {bodyError}
                </div>
              )}
            </div>
            <p className={styles.count}>
              {body.length.toLocaleString('ko-KR')} / {MAIL_BODY_MAX.toLocaleString('ko-KR')}자
            </p>
            <p className={styles.privacy}>
              <span aria-hidden="true">🔒</span>
              <span>
                메일 원문은 <b>저장하지 않고 외부로 보내지도 않습니다.</b> 이 기기에서 규칙으로 정리한 결과만, 확인을 누를
                때 저장합니다. 주민등록번호·계좌번호 등은 지운 뒤 붙여넣는 것을 권장합니다.
              </span>
            </p>
            <Button block onClick={analyze}>
              정리하기
            </Button>
          </Card>
        ) : (
          <Card title={draft.editing ? '요청 수정' : '정리 결과 확인'}>
            {!draft.editing && (
              <p className={styles.warn} role="note">
                자동으로 찾은 <b>후보</b>입니다. 원문과 비교해 고친 뒤 저장해 주세요.
                {draft.sensitive.length > 0 && (
                  <>
                    <br />
                    원문에서 {draft.sensitive.join('·')}로 보이는 값을 찾아 결과에서는 ***로 가렸습니다.
                  </>
                )}
              </p>
            )}
            <div className={ledgerStyles.field}>
              <label className={ledgerStyles.label} htmlFor="mail-draft-client">
                거래처
              </label>
              <select
                id="mail-draft-client"
                className={ledgerStyles.select}
                value={draft.clientId}
                onChange={(e) => patch({ clientId: e.target.value })}
              >
                <option value="">선택 안 함</option>
                {clientOptions.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <TextField
              label="요청 제목 *"
              value={draft.title}
              maxLength={MAIL_TITLE_MAX}
              error={errors.title}
              onChange={(e) => {
                patch({ title: e.target.value })
                setErrors((x) => ({ ...x, title: undefined }))
              }}
            />
            <div className={ledgerStyles.field}>
              <label className={ledgerStyles.label} htmlFor="mail-summary">
                요약
              </label>
              <textarea
                id="mail-summary"
                className={ledgerStyles.textarea}
                value={draft.summary}
                maxLength={MAIL_SUMMARY_MAX}
                onChange={(e) => patch({ summary: e.target.value })}
              />
            </div>
            <TextField
              label="마감일"
              type="date"
              value={draft.due}
              error={errors.due}
              hint={draft.due ? undefined : '마감일을 찾지 못했습니다. 있으면 직접 입력해 주세요.'}
              onChange={(e) => {
                patch({ due: e.target.value })
                setErrors((x) => ({ ...x, due: undefined }))
              }}
            />
            {draft.candidates.length > 0 && (
              <div className={styles.chips} role="group" aria-label="찾은 날짜 후보">
                {draft.candidates.map((c) => (
                  <button
                    key={c.date}
                    type="button"
                    className={`${styles.chip} ${draft.due === c.date ? styles.chipOn : ''}`}
                    aria-pressed={draft.due === c.date}
                    title={c.text}
                    onClick={() => patch({ due: c.date })}
                  >
                    {formatShortDate(c.date)}
                  </button>
                ))}
                {draft.due && (
                  <button type="button" className={styles.chip} onClick={() => patch({ due: '' })}>
                    마감 없음
                  </button>
                )}
              </div>
            )}

            <div className={ledgerStyles.label} id="mail-docs-label">
              필요 서류·할 일 ({draft.docs.length}/{MAIL_DOCS_MAX})
            </div>
            <div role="group" aria-labelledby="mail-docs-label">
              {draft.docs.map((d, i) => (
                <div key={d.key} className={styles.docRow}>
                  <input
                    className={styles.docInput}
                    value={d.title}
                    maxLength={MAIL_DOC_MAX}
                    aria-label={`서류 ${i + 1}`}
                    onChange={(e) =>
                      patch({ docs: draft.docs.map((x) => (x.key === d.key ? { ...x, title: e.target.value } : x)) })
                    }
                  />
                  <button
                    type="button"
                    className={styles.iconBtn}
                    aria-label={`서류 ${i + 1} 삭제`}
                    onClick={() => patch({ docs: draft.docs.filter((x) => x.key !== d.key) })}
                  >
                    삭제
                  </button>
                </div>
              ))}
            </div>
            {errors.docs && (
              <p role="alert" style={{ margin: '0 0 8px', fontSize: 13, color: 'var(--color-danger)' }}>
                {errors.docs}
              </p>
            )}
            {draft.docs.length < MAIL_DOCS_MAX && (
              <button
                type="button"
                className={styles.addDoc}
                onClick={() => patch({ docs: [...draft.docs, { key: nextKey(), title: '', done: false }] })}
              >
                + 서류·할 일 추가
              </button>
            )}

            <div className={ledgerStyles.actions}>
              <Button variant="ghost" onClick={() => setDraft(null)}>
                {draft.editing ? '취소' : '다시 붙여넣기'}
              </Button>
              <Button loading={saving} onClick={save}>
                {draft.editing ? '수정 저장' : '확인하고 저장'}
              </Button>
            </div>
          </Card>
        )}

        <Card title={`정리한 요청${openCount ? ` · 진행 중 ${openCount}건` : ''}`}>
          <div className={ledgerStyles.tabs} role="tablist" aria-label="요청 상태">
            {(
              [
                ['open', '진행 중'],
                ['done', '완료'],
                ['all', '전체'],
              ] as [Filter, string][]
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={filter === k}
                className={`${ledgerStyles.tab} ${filter === k ? ledgerStyles.tabOn : ''}`}
                onClick={() => setFilter(k)}
              >
                {label}
              </button>
            ))}
          </div>

          {tasks.error && <p role="alert">{tasks.error}</p>}
          {!tasks.loading && shown.length === 0 && (
            <EmptyState
              icon={<MailIcon size={28} />}
              title={filter === 'done' ? '완료한 요청이 없습니다' : '정리한 요청이 없습니다'}
              text="메일을 붙여넣고 정리하기를 누르면 여기에 체크리스트가 생깁니다."
            />
          )}

          {shown.map((t) => {
            const p = mailProgress(t)
            const d = t.due ? daysUntil(t.due, today) : null
            return (
              <article key={t.id} className={`${styles.task} ${t.done ? styles.taskDone : ''}`} aria-label={t.title}>
                <div className={styles.taskHead}>
                  <h3 className={styles.taskTitle}>{t.title}</h3>
                  {t.done ? (
                    <StatusChip tone="success">완료</StatusChip>
                  ) : d === null ? (
                    <StatusChip>마감 없음</StatusChip>
                  ) : (
                    <StatusChip tone={d < 0 ? 'danger' : d <= 7 ? 'warning' : 'neutral'}>
                      {d < 0 ? `${-d}일 지남` : formatDday(d)}
                    </StatusChip>
                  )}
                </div>
                <p className={styles.taskMeta}>
                  {[t.clientName, t.due ? `마감 ${formatShortDate(t.due)}` : null, p.total ? `서류 ${p.done}/${p.total}` : null]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
                {t.summary && <p className={styles.taskSummary}>{t.summary}</p>}
                {t.docs.map((doc, i) => (
                  <label key={i} className={styles.docCheck}>
                    <input
                      type="checkbox"
                      className={homeStyles.checkbox}
                      checked={doc.done}
                      onChange={(e) => void run(setMailDocDone(uid, t, i, e.target.checked))}
                    />
                    <span>{doc.title}</span>
                  </label>
                ))}
                <div className={styles.taskActions}>
                  {pendingDelete === t.id ? (
                    <>
                      <span style={{ fontSize: 13, alignSelf: 'center' }}>삭제할까요?</span>
                      <button type="button" className={styles.linkBtn} onClick={() => setPendingDelete(null)}>
                        취소
                      </button>
                      <button
                        type="button"
                        className={`${styles.linkBtn} ${styles.linkDanger}`}
                        onClick={() => {
                          setPendingDelete(null)
                          void run(deleteMailTask(uid, t.id), `'${t.title}' 요청을 삭제했습니다.`)
                        }}
                      >
                        삭제
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        className={styles.linkBtn}
                        onClick={() =>
                          void run(setMailTaskDone(uid, t.id, !t.done), t.done ? '다시 진행 중으로 옮겼습니다.' : '처리 완료로 옮겼습니다.')
                        }
                      >
                        {t.done ? '다시 진행' : '처리 완료'}
                      </button>
                      <button type="button" className={styles.linkBtn} onClick={() => edit(t)}>
                        수정
                      </button>
                      <button
                        type="button"
                        className={`${styles.linkBtn} ${styles.linkDanger}`}
                        onClick={() => setPendingDelete(t.id)}
                      >
                        삭제
                      </button>
                    </>
                  )}
                </div>
              </article>
            )
          })}
          <p className={ledgerStyles.note}>
            마감일이 있는 진행 중 요청은 일정 탭 달력과 홈 알림에도 표시됩니다.
          </p>
        </Card>
      </CardGrid>
    </>
  )
}
