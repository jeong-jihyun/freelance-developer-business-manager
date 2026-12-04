import { useMemo, useRef, useState, type DragEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Card } from '../components/ui'
import { Button } from '../components/ui/form'
import { useToast } from '../components/ui/Toast'
import { useAuth } from '../features/auth/AuthProvider'
import styles from '../features/cardImport/import.module.css'
import homeStyles from '../features/home/home.module.css'
import { AI_MAX_PER_RUN, aiCategorize, describeAiError, suggestCategory } from '../lib/cardImport/categorize'
import { commitImport, dupKey, existingKeys, type ImportRow } from '../lib/cardImport/commit'
import { detectColumns, extractTxns, merchantKey, vatFromTaxType, type ColumnMap } from '../lib/cardImport/parse'
import { ImportFileError, readTableFile, type Table } from '../lib/cardImport/readFile'
import { downloadImportTemplate, exportImportReview } from '../lib/cardImport/xlsxExport'
import { won } from '../lib/clients'
import { describeFirebaseError, useDocData } from '../lib/db'
import { EXPENSE_CATEGORY_LABEL, fetchExpensesBetween } from '../lib/ledger'
import { paths, type ExpenseCategory, type UserSettings } from '../lib/schema'

type Step = 'upload' | 'map' | 'review' | 'done'
type Filter = 'all' | 'include' | 'uncategorized' | 'excluded'

const SRC_LABEL: Record<ImportRow['source'], string> = {
  learned: '학습',
  rule: '규칙',
  ai: 'AI 추천',
  none: '미분류',
  user: '직접 선택',
}

const colName = (t: Table, map: ColumnMap, i: number) =>
  map.headerRow >= 0 ? String(t[map.headerRow]?.[i] ?? `열 ${i + 1}`) || `열 ${i + 1}` : `열 ${i + 1}`

/** 카드사 엑셀 → 장부 경비 일괄 등록 (규칙 + 학습 + Gemini 보조) */
export default function CardImportPage() {
  const { user } = useAuth()
  const uid = user?.uid ?? ''
  const toast = useToast()
  const navigate = useNavigate()
  const settings = useDocData<UserSettings>(uid ? paths.settings(uid) : null)
  const learned = useMemo(() => settings.data?.merchantCategories ?? {}, [settings.data])

  const [step, setStep] = useState<Step>('upload')
  const [fileName, setFileName] = useState('')
  const [table, setTable] = useState<Table>([])
  const [map, setMap] = useState<ColumnMap | null>(null)
  const [rows, setRows] = useState<ImportRow[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [dragging, setDragging] = useState(false)
  const [filter, setFilter] = useState<Filter>('all')
  const [aiBusy, setAiBusy] = useState(false)
  const [aiUsed, setAiUsed] = useState(false)
  const [aiProgress, setAiProgress] = useState('')
  const [savedCount, setSavedCount] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)

  async function onFile(file: File | undefined) {
    if (!file) return
    setError(null)
    setBusy(true)
    try {
      const t = await readTableFile(file)
      if (t.length < 2) throw new ImportFileError('내역이 비어 있습니다.')
      setTable(t)
      setFileName(file.name)
      const m = detectColumns(t)
      if (m) {
        setMap(m)
      } else {
        setMap({ headerRow: 0, date: 0, merchant: 1, amount: 2, status: -1 })
        toast.show('열을 자동으로 찾지 못했습니다. 날짜·가맹점·금액 열을 직접 골라 주세요.', 'error')
      }
      setStep('map')
    } catch (e) {
      setError(e instanceof ImportFileError ? e.message : '파일을 읽지 못했습니다. 파일 형식을 확인해 주세요.')
    } finally {
      setBusy(false)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  async function analyze() {
    if (!map) return
    setBusy(true)
    try {
      const txns = extractTxns(table, map)
      if (!txns.length) throw new ImportFileError('가져올 내역이 없습니다. 열 선택을 확인해 주세요.')
      const dates = txns.map((t) => t.date).filter((d): d is string => !!d).sort()
      const existing = dates.length
        ? existingKeys(await fetchExpensesBetween(uid, dates[0], dates[dates.length - 1]))
        : new Map<string, number>()
      const next: ImportRow[] = txns.map((t, i) => {
        const amount = Math.abs(t.amount ?? 0)
        const sug = suggestCategory(t.merchant, learned)
        const key = t.date ? dupKey(t.date, amount, t.merchant) : ''
        const isBank = map.kind === 'bank'
        const vat = isBank ? false : (vatFromTaxType(t.taxType) ?? true)
        const self = (user?.displayName ?? '').replace(/\s/g, '')
        const who = t.merchant.replace(/\s/g, '')
        const excludeReason = !isBank
          ? undefined
          : /카드/.test(`${t.memo ?? ''}${t.merchant}`)
            ? '카드대금 — 카드 경비와 중복될 수 있음'
            : self && who === self
              ? '본인 계좌 이체'
              : /^[\d\-\s]+$/.test(t.merchant)
                ? '계좌로 이체 — 용도 확인 필요'
                : undefined
        const note = [
          t.taxType ? `과세유형: ${t.taxType}` : null,
          t.bizNo ? `사업자번호: ${t.bizNo}` : null,
          t.memo ? `적요: ${t.memo}` : null,
        ]
          .filter(Boolean)
          .join(' · ')
        // 장부에 같은 건이 남아 있는 만큼만 중복 처리(파일 안의 같은 거래 2건은 각각 등록 가능)
        const left = key ? (existing.get(key) ?? 0) : 0
        const duplicate = left > 0
        if (duplicate) existing.set(key, left - 1)
        return {
          id: `r${i}`,
          include: !t.problem && !t.canceled && !duplicate && amount > 0 && !excludeReason,
          foreign: t.foreign,
          vatIncluded: vat,
          evidence: isBank ? 'other' : 'card',
          note: note || undefined,
          excludeReason,
          date: t.date ?? '',
          merchant: t.merchant,
          name: t.merchant,
          amount,
          category: sug.category,
          source: sug.source,
          duplicate,
          canceled: t.canceled,
          problem: t.problem ?? (amount === 0 && !t.foreign ? '금액 0원' : undefined),
        }
      })
      setRows(next)
      setFilter('all')
      setStep('review')
    } catch (e) {
      toast.show(e instanceof ImportFileError ? e.message : describeFirebaseError(e), 'error')
    } finally {
      setBusy(false)
    }
  }

  const unclassified = rows.filter((r) => !r.category && !r.problem && !r.canceled)

  async function runAi() {
    setAiBusy(true)
    try {
      const result = await aiCategorize(
        unclassified.map((r) => r.merchant),
        (done, total) => setAiProgress(`가맹점 ${done}/${total}곳 분류 중…`),
      )
      let n = 0
      setRows((rs) =>
        rs.map((r) => {
          if (r.category || r.problem || r.canceled) return r
          const c = result[merchantKey(r.merchant)]
          if (!c) return r
          n++
          return { ...r, category: c, source: 'ai' }
        }),
      )
      setAiUsed(true)
      toast.show(`AI가 ${n || Object.keys(result).length}건의 분류를 추천했습니다. 확인 후 등록하세요.`, 'success')
    } catch (e) {
      toast.show(describeAiError(e), 'error')
    } finally {
      setAiBusy(false)
      setAiProgress('')
    }
  }

  const update = (id: string, patch: Partial<ImportRow>) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r)))

  const registrable = rows.filter((r) => r.include && !r.problem && !r.canceled && r.amount > 0)
  const total = registrable.reduce((a, r) => a + r.amount, 0)
  const shown = rows.filter((r) =>
    filter === 'all'
      ? true
      : filter === 'include'
        ? r.include && !r.problem && !r.canceled && r.amount > 0
        : filter === 'uncategorized'
          ? !r.category && !r.problem && !r.canceled
          : !r.include || r.problem || r.canceled || !r.amount,
  )

  async function register() {
    if (!registrable.length) return
    setBusy(true)
    try {
      const n = await commitImport(uid, rows, fileName)
      setSavedCount(n)
      setStep('done')
      toast.show(`${n}건을 장부에 등록했습니다.`, 'success')
    } catch (e) {
      toast.show(describeFirebaseError(e), 'error')
    } finally {
      setBusy(false)
    }
  }

  function reset() {
    setStep('upload')
    setTable([])
    setRows([])
    setMap(null)
    setAiUsed(false)
    setError(null)
  }

  const STEP_ORDER: Step[] = ['upload', 'map', 'review', 'done']
  const stepIdx = STEP_ORDER.indexOf(step)
  const headerOptions = map ? Array.from({ length: Math.max(...table.slice(0, 40).map((r) => r.length)) }, (_, i) => i) : []

  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <h2 style={{ margin: 0, font: 'var(--font-title)', color: 'var(--color-brand-900)' }}>카드·통장 내역 가져오기</h2>
        <Link to="/ledger" style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--color-brand-600)', textDecoration: 'none' }}>
          장부로
        </Link>
      </div>

      <div className={styles.steps} aria-label="진행 단계">
        {['파일 올리기', '열 확인', '검토', '완료'].map((s, i) => (
          <span key={s} className={i === stepIdx ? styles.on : i < stepIdx ? styles.done : ''} aria-current={i === stepIdx ? 'step' : undefined}>
            {i + 1}. {s}
          </span>
        ))}
      </div>

      {step === 'upload' && (
        <Card>
          <label
            className={`${styles.drop} ${dragging ? styles.dragging : ''}`}
            onDragOver={(e: DragEvent) => {
              e.preventDefault()
              setDragging(true)
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e: DragEvent) => {
              e.preventDefault()
              setDragging(false)
              void onFile(e.dataTransfer.files[0])
            }}
          >
            <span className={styles.dropTitle}>{busy ? '파일을 읽는 중…' : '카드사·은행 엑셀 파일 선택'}</span>
            <span className={styles.dropSub}>.xlsx · .xls · .csv (10MB 이하)</span>
            <input
              ref={inputRef}
              type="file"
              accept=".xlsx,.xls,.csv,.txt"
              className="sr-only"
              aria-label="카드 내역 파일 선택"
              disabled={busy}
              onChange={(e) => void onFile(e.target.files?.[0])}
            />
          </label>
          {error && (
            <p className={homeStyles.errorBox} role="alert" style={{ marginTop: 12 }}>
              {error}
            </p>
          )}
          <div className={styles.info}>
            <b>이렇게 처리됩니다</b>
            <ul>
              <li>파일은 이 기기 브라우저 안에서만 읽습니다. 원본 파일은 저장·전송하지 않습니다.</li>
              <li>카드 이용 내역(부가세용 포함)과 통장 거래내역(출금만)을 읽을 수 있습니다.</li>
              <li>날짜·가맹점·금액·취소 열을 자동으로 찾고, 취소·중복·카드대금·본인 이체는 기본 제외합니다.</li>
              <li>등록 전에 모든 건을 검토하고 고칠 수 있습니다.</li>
            </ul>
          </div>
          <Button variant="secondary" block style={{ marginTop: 12 }} onClick={() => void downloadImportTemplate()}>
            업로드 양식(.xlsx) 내려받기
          </Button>
        </Card>
      )}

      {step === 'map' && map && (
        <Card title="열 확인">
          <p style={{ margin: '0 0 12px', fontSize: 13, color: 'var(--color-muted)' }}>
            <b style={{ color: 'var(--color-text)' }}>{fileName}</b> ·{' '}
            {map.kind === 'bank' ? '통장 거래내역으로 인식했습니다(출금만 가져옴). ' : '카드 이용 내역으로 인식했습니다. '}
            자동으로 찾은 열이 다르면 고쳐 주세요.
          </p>
          <div className={styles.mapGrid}>
            {(
              [
                ['date', '날짜 열'],
                ['merchant', map.kind === 'bank' ? '받는 분 열' : '가맹점 열'],
                ['amount', map.kind === 'bank' ? '출금액 열' : '금액(원화) 열'],
                ['status', '취소·상태 열'],
              ] as [keyof ColumnMap, string][]
            ).map(([k, label]) => (
              <div key={k}>
                <label className={styles.label} htmlFor={`map-${k}`}>
                  {label}
                </label>
                <select
                  id={`map-${k}`}
                  className={styles.select}
                  value={map[k]}
                  onChange={(e) => setMap({ ...map, [k]: Number(e.target.value) })}
                >
                  {k === 'status' && <option value={-1}>없음</option>}
                  {headerOptions.map((i) => (
                    <option key={i} value={i}>
                      {colName(table, map, i)}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>
          <div className={styles.tableScroll}>
            <table className={styles.preview}>
              <caption className="sr-only">미리보기 5줄</caption>
              <thead>
                <tr>
                  <th scope="col">날짜</th>
                  <th scope="col">가맹점</th>
                  <th scope="col">금액</th>
                  <th scope="col">상태</th>
                </tr>
              </thead>
              <tbody>
                {table.slice(map.headerRow + 1, map.headerRow + 6).map((r, i) => (
                  <tr key={i}>
                    <td>{String(r[map.date] instanceof Date ? (r[map.date] as Date).toISOString().slice(0, 10) : (r[map.date] ?? ''))}</td>
                    <td>{String(r[map.merchant] ?? '')}</td>
                    <td>{String(r[map.amount] ?? '')}</td>
                    <td>{map.status >= 0 ? String(r[map.status] ?? '') : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 8, marginTop: 16 }}>
            <Button variant="ghost" onClick={reset}>
              다른 파일
            </Button>
            <Button onClick={() => void analyze()} loading={busy}>
              분석하기
            </Button>
          </div>
        </Card>
      )}

      {step === 'review' && (
        <Card title={`검토 · ${rows.length}건`}>
          {rows.some((r) => r.foreign !== undefined && !r.amount) && (
            <p className={homeStyles.errorBox} style={{ background: 'var(--color-warning-bg)', color: 'var(--color-warning)', marginBottom: 12 }}>
              해외 결제 {rows.filter((r) => r.foreign !== undefined && !r.amount).length}건은 원화 금액이 없습니다. 카드
              명세서의 청구 금액을 입력하면 등록할 수 있습니다.
            </p>
          )}
          <div className={styles.summaryBar}>
            <div>
              <b>{registrable.length}건</b>
              <span>등록 대상</span>
            </div>
            <div>
              <b>{won(total)}</b>
              <span>등록 합계</span>
            </div>
            <div>
              <b>{rows.filter((r) => r.duplicate).length}건</b>
              <span>이미 장부에 있음</span>
            </div>
            <div>
              <b>{rows.filter((r) => r.canceled || r.problem).length}건</b>
              <span>취소·확인 필요</span>
            </div>
          </div>

          {unclassified.length > 0 && (
            <div className={styles.aiBox}>
              <b>미분류 {unclassified.length}건</b> — AI로 분류를 추천받을 수 있습니다.
              <br />
              AI(Gemini)에는 <b>가맹점명만</b> 보내며 금액·날짜·카드번호는 보내지 않습니다. 무료 사용 조건상 Google이
              입력 내용을 서비스 개선에 사용할 수 있습니다.
              <Button
                variant="secondary"
                block
                style={{ marginTop: 8, background: '#fff' }}
                loading={aiBusy}
                onClick={() => void runAi()}
              >
                {aiBusy && aiProgress
                  ? aiProgress
                  : aiUsed
                    ? `AI로 남은 ${unclassified.length}건 분류하기`
                    : `AI로 ${unclassified.length}건 분류 추천받기`}
              </Button>
              {new Set(unclassified.map((r) => merchantKey(r.merchant))).size > AI_MAX_PER_RUN && (
                <span style={{ display: 'block', marginTop: 6, color: 'var(--color-muted)' }}>
                  가맹점이 많아 한 번에 {AI_MAX_PER_RUN}곳까지 분류합니다. 남은 건은 버튼을 다시 누르세요.
                </span>
              )}
            </div>
          )}

          <div className={styles.filters} role="tablist" aria-label="보기">
            {(
              [
                ['all', '전체'],
                ['include', '등록 대상'],
                ['uncategorized', '미분류'],
                ['excluded', '제외'],
              ] as [Filter, string][]
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={filter === k}
                className={`${styles.chip} ${filter === k ? styles.chipOn : ''}`}
                onClick={() => setFilter(k)}
              >
                {label}
              </button>
            ))}
          </div>

          <div style={{ display: 'flex', gap: 8, marginBottom: 4 }}>
            <button
              type="button"
              className={styles.linkBtn}
              onClick={() =>
                setRows((rs) => rs.map((r) => (r.problem || r.canceled || !r.amount ? r : { ...r, include: true })))
              }
            >
              모두 선택
            </button>
            <button type="button" className={styles.linkBtn} onClick={() => setRows((rs) => rs.map((r) => ({ ...r, include: false })))}>
              모두 해제
            </button>
          </div>

          {shown.map((r) => {
            const blocked = !!r.problem || r.canceled
            return (
              <div key={r.id} className={`${styles.row} ${!r.include || blocked ? styles.rowMuted : ''}`}>
                <input
                  type="checkbox"
                  className={homeStyles.checkbox}
                  style={{ marginTop: 2 }}
                  checked={r.include && !blocked && r.amount > 0}
                  disabled={blocked || !r.amount}
                  aria-label={`${r.merchant} ${won(r.amount)} 등록`}
                  onChange={(e) => update(r.id, { include: e.target.checked })}
                />
                <div style={{ minWidth: 0 }}>
                  <div className={styles.rowTop}>
                    <span>{r.date || '날짜 없음'}</span>
                    <span className={styles.amount}>{r.foreign && !r.amount ? `$${r.foreign}` : won(r.amount)}</span>
                  </div>
                  <div className={styles.merchant}>{r.merchant}</div>
                </div>
                {!blocked && r.foreign !== undefined && (
                  <div className={styles.rowFields} style={{ gridTemplateColumns: '1fr' }}>
                    <input
                      className={styles.input}
                      inputMode="numeric"
                      placeholder={`해외 결제 $${r.foreign} — 청구된 원화 금액 입력`}
                      aria-label={`${r.merchant} 원화 금액`}
                      value={r.amount ? r.amount.toLocaleString('ko-KR') : ''}
                      onChange={(e) => {
                        const n = Number(e.target.value.replace(/\D/g, '').slice(0, 12) || 0)
                        update(r.id, { amount: n, include: n > 0 })
                      }}
                    />
                  </div>
                )}
                {!blocked && (
                  <div className={styles.rowFields}>
                    <input
                      className={styles.input}
                      aria-label={`${r.merchant} 항목명`}
                      value={r.name}
                      maxLength={60}
                      onChange={(e) => update(r.id, { name: e.target.value })}
                    />
                    <select
                      className={styles.input}
                      aria-label={`${r.merchant} 분류`}
                      value={r.category ?? ''}
                      onChange={(e) =>
                        update(r.id, { category: (e.target.value || null) as ExpenseCategory | null, source: 'user' })
                      }
                    >
                      <option value="">분류 선택</option>
                      {(Object.keys(EXPENSE_CATEGORY_LABEL) as ExpenseCategory[]).map((k) => (
                        <option key={k} value={k}>
                          {EXPENSE_CATEGORY_LABEL[k]}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                <div className={styles.tags}>
                  {r.problem && <span className={`${styles.tag} ${styles.tagBad}`}>{r.problem}</span>}
                  {r.canceled && <span className={`${styles.tag} ${styles.tagBad}`}>취소·환불 — 제외</span>}
                  {r.duplicate && <span className={`${styles.tag} ${styles.tagWarn}`}>이미 장부에 있음</span>}
                  {r.excludeReason && <span className={`${styles.tag} ${styles.tagWarn}`}>{r.excludeReason}</span>}
                  {!blocked && r.evidence === 'card' && !r.vatIncluded && (
                    <span className={styles.tag}>부가세 없음{r.note?.includes('과세유형') ? ` (${/과세유형: ([^·]+)/.exec(r.note)?.[1]?.trim()})` : ''}</span>
                  )}
                  {r.evidence === 'other' && !blocked && <span className={styles.tag}>계좌이체</span>}
                  {r.foreign !== undefined && (
                    <span className={`${styles.tag} ${styles.tagWarn}`}>
                      해외 결제{r.amount ? '' : ' — 원화 금액 입력 필요'}
                    </span>
                  )}
                  {!blocked && (
                    <span
                      className={`${styles.tag} ${r.source === 'ai' ? styles.tagAi : r.source === 'learned' ? styles.tagLearned : ''}`}
                    >
                      {SRC_LABEL[r.source]}
                    </span>
                  )}
                </div>
              </div>
            )
          })}

          <div className={styles.links}>
            <button type="button" className={styles.linkBtn} onClick={() => void exportImportReview(rows, fileName)}>
              분석 결과(.xlsx) 내려받기
            </button>
            <button type="button" className={styles.linkBtn} onClick={() => setStep('map')}>
              열 다시 선택
            </button>
          </div>

          <div className={styles.footer}>
            <div>
              <b>
                {registrable.length}건 · {won(total)}
              </b>
              <small>
                {map?.kind === 'bank'
                  ? '증빙: 기타(계좌이체) · 부가세 없음으로 등록'
                  : rows.some((r) => !r.vatIncluded)
                    ? '증빙: 사업용 카드 · 일반과세자 가맹점만 부가세 포함'
                    : '증빙: 사업용 카드 · 부가세 포함으로 등록'}
              </small>
            </div>
            <Button onClick={() => void register()} loading={busy} disabled={!registrable.length}>
              장부에 등록
            </Button>
          </div>
          <p style={{ margin: '10px 0 0', fontSize: 11.5, color: 'var(--color-muted)' }}>
            고른 분류는 가맹점별로 기억해 다음 가져오기부터 자동 적용합니다. 필요경비 인정 여부는 사업 관련성과 증빙에
            따라 다릅니다.
          </p>
        </Card>
      )}

      {step === 'done' && (
        <Card title="등록 완료">
          <p style={{ margin: '0 0 12px', fontSize: 15 }}>
            <b>{savedCount}건</b>을 장부 경비로 등록했습니다.
          </p>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <Button variant="secondary" onClick={reset}>
              다른 파일 가져오기
            </Button>
            <Button onClick={() => navigate('/ledger')}>장부 보기</Button>
          </div>
        </Card>
      )}
    </>
  )
}
