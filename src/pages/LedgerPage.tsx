import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ChevronRightIcon } from '../components/icons'
import { Card, CardGrid, PageHeader } from '../components/ui'
import { Button } from '../components/ui/form'
import { useToast } from '../components/ui/Toast'
import { useAuth } from '../features/auth/AuthProvider'
import { useClients } from '../features/clients/ClientsContext'
import homeStyles from '../features/home/home.module.css'
import EntryForm, { type EntryTarget } from '../features/ledger/EntryForm'
import MonthlyBars from '../features/ledger/MonthlyBars'
import styles from '../features/ledger/ledger.module.css'
import { won } from '../lib/clients'
import { describeFirebaseError, useYearCollection } from '../lib/db'
import { toYMD } from '../lib/dates'
import {
  EXPENSE_CATEGORY_LABEL,
  deleteExpense,
  deleteIncome,
  downloadText,
  ledgerCsv,
  ledgerRows,
  summarizeYear,
  type LedgerRow,
  type PeriodSum,
} from '../lib/ledger'
import { exportLedgerXlsx } from '../lib/cardImport/xlsxExport'
import { paths, type Expense, type OtherIncome } from '../lib/schema'

type Tab = 'all' | 'sales' | 'expense'

function HalfTable({ h1, h2, total }: { h1: PeriodSum; h2: PeriodSum; total: PeriodSum }) {
  const rows: [string, (p: PeriodSum) => number][] = [
    ['매출(공급가액)', (p) => p.sales],
    ['경비', (p) => p.expense],
    ['차액', (p) => p.sales - p.expense],
    ['받은 부가세', (p) => p.vatOut],
    ['낸 부가세', (p) => p.vatIn],
    ['원천징수(3.3%)', (p) => p.withholding],
  ]
  return (
    <table className={styles.halfTable}>
      <thead>
        <tr>
          <th scope="col">
            <span className="sr-only">항목</span>
          </th>
          <th scope="col">1기 (1~6월)</th>
          <th scope="col">2기 (7~12월)</th>
          <th scope="col">연간</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(([label, f]) => (
          <tr key={label}>
            <th scope="row">{label}</th>
            {[h1, h2, total].map((p, i) => (
              <td key={i} className={f(p) < 0 ? styles.negative : ''}>
                {won(f(p))}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/** UI-05 장부: 연도 이동 · 연간/반기 집계 · 월별 그래프 · 분류별 경비 · 원장 목록 · CSV */
export default function LedgerPage() {
  const { user } = useAuth()
  const uid = user?.uid ?? ''
  const toast = useToast()
  const navigate = useNavigate()
  const { clients, billings } = useClients()
  const [today] = useState(() => new Date())
  const [year, setYear] = useState(() => today.getFullYear())
  const expenses = useYearCollection<Expense>(uid ? paths.expenses(uid) : null, year)
  const incomes = useYearCollection<OtherIncome>(uid ? paths.incomes(uid) : null, year)
  const [tab, setTab] = useState<Tab>('all')
  const [form, setForm] = useState<EntryTarget | null>(null)
  const [pendingDelete, setPendingDelete] = useState<LedgerRow | null>(null)

  const summary = useMemo(
    () => summarizeYear(year, billings, expenses.data, incomes.data),
    [year, billings, expenses.data, incomes.data],
  )
  const rows = useMemo(
    () =>
      ledgerRows(year, billings, clients, expenses.data, incomes.data).filter(
        (r) => tab === 'all' || (tab === 'expense' ? r.kind === 'expense' : r.kind !== 'expense'),
      ),
    [year, billings, clients, expenses.data, incomes.data, tab],
  )
  const net = summary.total.sales - summary.total.expense
  const thisYear = today.getFullYear()
  const defaultDate = year === thisYear ? toYMD(today) : `${year}-01-01`
  const maxCat = summary.byCategory[0]?.amount ?? 0

  async function exportXlsx() {
    try {
      await exportLedgerXlsx(year, billings, clients, expenses.data, incomes.data)
      toast.show(`${year}년 장부를 엑셀로 내려받았습니다.`, 'success')
    } catch {
      toast.show('엑셀 파일을 만들지 못했습니다. 다시 시도해 주세요.', 'error')
    }
  }

  function exportCsv() {
    const csv = ledgerCsv(year, billings, clients, expenses.data, incomes.data)
    downloadText(`장부_${year}.csv`, csv)
    toast.show(`${year}년 장부를 CSV로 내려받았습니다.`, 'success')
  }

  async function confirmDelete() {
    if (!pendingDelete) return
    try {
      if (pendingDelete.kind === 'expense') await deleteExpense(uid, pendingDelete.item.id)
      if (pendingDelete.kind === 'income') await deleteIncome(uid, pendingDelete.item.id)
      toast.show(`'${pendingDelete.title}' 기록을 삭제했습니다.`)
    } catch (e) {
      toast.show(describeFirebaseError(e), 'error')
    } finally {
      setPendingDelete(null)
    }
  }

  // 월별로 묶기
  const groups: { ym: string; items: LedgerRow[] }[] = []
  for (const r of rows) {
    const g = groups[groups.length - 1]
    if (g && g.ym === r.ym) g.items.push(r)
    else groups.push({ ym: r.ym, items: [r] })
  }

  return (
    <>
      <PageHeader title="장부" description="매출·경비를 기록하고 1기·2기 부가세와 연간 합계를 확인합니다." />
      <div className={styles.yearBar}>
        <h2 className={styles.yearTitle} aria-live="polite">
          {year}년 장부
        </h2>
        <div className={homeStyles.monthNav}>
          {year !== thisYear && (
            <button type="button" className={homeStyles.thisMonth} onClick={() => setYear(thisYear)}>
              올해
            </button>
          )}
          <button type="button" className={homeStyles.monthBtn} aria-label="이전 연도" onClick={() => setYear((y) => y - 1)}>
            <ChevronRightIcon size={20} style={{ transform: 'rotate(180deg)' }} />
          </button>
          <button type="button" className={homeStyles.monthBtn} aria-label="다음 연도" onClick={() => setYear((y) => y + 1)}>
            <ChevronRightIcon size={20} />
          </button>
        </div>
      </div>

      {(expenses.error || incomes.error) && (
        <p className={homeStyles.errorBox}>{expenses.error ?? incomes.error}</p>
      )}

      <CardGrid>
        <Card title="연간 요약">
          <div className={styles.stats}>
            <div>
              <div className={styles.statLabel}>매출 (공급가액)</div>
              <div className={styles.statValue}>{won(summary.total.sales)}</div>
            </div>
            <div>
              <div className={styles.statLabel}>경비</div>
              <div className={styles.statValue}>{won(summary.total.expense)}</div>
            </div>
            <div>
              <div className={styles.statLabel}>차액 (매출 − 경비)</div>
              <div className={`${styles.statValue} ${net < 0 ? styles.negative : ''}`}>{won(net)}</div>
            </div>
          </div>
          <p className={styles.note}>
            매출은 확정한 거래처 청구 + 기타 매출의 공급가액입니다. 차액은 세금 계산 전 단순 차이입니다.
          </p>
        </Card>

        <Card title="월별 매출·경비">
          <MonthlyBars
            title={`${year}년 월별 매출·경비`}
            data={summary.months.map((m, i) => ({ label: `${i + 1}월`, sales: m.sales, expense: m.expense }))}
            highlight={year === thisYear ? today.getMonth() : undefined}
          />
        </Card>

        <Card title="1기·2기 집계">
          <div className={styles.halfWrap}>
            <HalfTable h1={summary.h1} h2={summary.h2} total={summary.total} />
          </div>
          <p className={styles.note}>
            부가세·원천징수 금액은 입력값으로 계산한 참고값입니다. 실제 신고 금액은 홈택스 자료로 확인하세요.
          </p>
        </Card>

        <Card title="분류별 경비">
          {summary.byCategory.length === 0 ? (
            <p style={{ margin: 0, fontSize: 13.5, color: 'var(--color-muted)' }}>아직 경비 기록이 없습니다.</p>
          ) : (
            summary.byCategory.map((c) => (
              <div key={c.category} className={styles.catRow}>
                <span>{EXPENSE_CATEGORY_LABEL[c.category]}</span>
                <span className={styles.catBar} style={{ width: `${Math.max(4, (c.amount / maxCat) * 100)}%` }} />
                <span className={styles.catAmount}>{won(c.amount)}</span>
              </div>
            ))
          )}
        </Card>

        {form ? (
          <EntryForm
            key={form.item?.id ?? form.kind}
            uid={uid}
            target={form}
            defaultDate={defaultDate}
            onDone={() => setForm(null)}
          />
        ) : (
        <Card title="기록">
          <div className={styles.addRow}>
            <Button onClick={() => setForm({ kind: 'expense' })}>+ 경비</Button>
            <Button variant="secondary" onClick={() => setForm({ kind: 'income' })}>
              + 기타 매출
            </Button>
          </div>
          <Button variant="secondary" block style={{ marginBottom: 12 }} onClick={() => navigate('/ledger/import')}>
            카드·통장 내역 가져오기 (엑셀 업로드)
          </Button>

          <div className={styles.tabs} role="tablist" aria-label="기록 종류">
            {(
              [
                ['all', '전체'],
                ['sales', '매출'],
                ['expense', '경비'],
              ] as [Tab, string][]
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={tab === k}
                className={`${styles.tab} ${tab === k ? styles.tabOn : ''}`}
                onClick={() => setTab(k)}
              >
                {label}
              </button>
            ))}
          </div>

          {pendingDelete && (
            <div
              role="alertdialog"
              aria-label="기록 삭제 확인"
              style={{ marginBottom: 12, padding: 12, borderRadius: 12, background: 'var(--color-danger-bg)', fontSize: 13 }}
            >
              '{pendingDelete.title}' ({won(pendingDelete.amount)}) 기록을 삭제할까요?
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 8 }}>
                <Button variant="ghost" onClick={() => setPendingDelete(null)}>
                  취소
                </Button>
                <Button variant="danger" onClick={() => void confirmDelete()}>
                  삭제
                </Button>
              </div>
            </div>
          )}

          {expenses.loading || incomes.loading ? (
            <p style={{ color: 'var(--color-muted)', fontSize: 13 }}>불러오는 중…</p>
          ) : groups.length === 0 ? (
            <p style={{ margin: 0, fontSize: 13.5, color: 'var(--color-muted)' }}>
              {year}년 {tab === 'expense' ? '경비' : tab === 'sales' ? '매출' : ''} 기록이 없습니다.
            </p>
          ) : (
            groups.map((g) => {
              const plus = g.items.filter((r) => r.kind !== 'expense').reduce((a, r) => a + r.amount, 0)
              const minus = g.items.filter((r) => r.kind === 'expense').reduce((a, r) => a + r.amount, 0)
              return (
                <section key={g.ym} aria-label={`${Number(g.ym.slice(5))}월 기록`}>
                  <div className={styles.monthHead}>
                    <span>{Number(g.ym.slice(5))}월</span>
                    <span>
                      {plus ? `매출 ${won(plus)}` : ''}
                      {plus && minus ? ' · ' : ''}
                      {minus ? `경비 ${won(minus)}` : ''}
                    </span>
                  </div>
                  {g.items.map((r) => (
                    <div key={r.id} className={styles.entry}>
                      <span className={`${styles.badge} ${r.kind === 'expense' ? styles.badgeExpense : styles.badgeSales}`}>
                        {r.kind === 'expense' ? '경비' : '매출'}
                      </span>
                      <div className={styles.entryMain}>
                        <div className={styles.entryTitle}>
                          {r.kind === 'billing' ? <Link to={r.link}>{r.title}</Link> : r.title}
                        </div>
                        <div className={styles.entrySub}>
                          {r.date.slice(5).replace('-', '.')} · {r.sub}
                        </div>
                      </div>
                      <div>
                        <div className={`${styles.entryAmount} ${r.kind === 'expense' ? styles.minus : styles.plus}`}>
                          {r.kind === 'expense' ? '−' : '+'}
                          {won(r.amount)}
                        </div>
                        {r.kind !== 'billing' && (
                          <div className={styles.entryActions}>
                            <button
                              type="button"
                              className={styles.linkBtn}
                              aria-label={`${r.title} 수정`}
                              onClick={() =>
                                setForm(r.kind === 'expense' ? { kind: 'expense', item: r.item } : { kind: 'income', item: r.item })
                              }
                            >
                              수정
                            </button>
                            <button
                              type="button"
                              className={`${styles.linkBtn} ${styles.danger}`}
                              aria-label={`${r.title} 삭제`}
                              onClick={() => setPendingDelete(r)}
                            >
                              삭제
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </section>
              )
            })
          )}

          <div className={styles.addRow} style={{ marginTop: 16, marginBottom: 0 }}>
            <Button variant="secondary" onClick={() => void exportXlsx()}>
              엑셀(.xlsx) 내려받기
            </Button>
            <Button variant="secondary" onClick={exportCsv}>
              CSV 내려받기
            </Button>
          </div>
          <p className={styles.note}>거래처 청구는 '거래처' 화면에서 수정합니다. 엑셀 파일에는 매출·경비·월별 집계 시트가 들어 있습니다.</p>
        </Card>
        )}
      </CardGrid>
    </>
  )
}
