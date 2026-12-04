import { useMemo, useState } from 'react'
import { ChevronRightIcon } from '../components/icons'
import { CardGrid, PageHeader } from '../components/ui'
import { useAuth } from '../features/auth/AuthProvider'
import HomeBillings from '../features/billing/HomeBillings'
import { useClients } from '../features/clients/ClientsContext'
import AlertBanner from '../features/home/AlertBanner'
import { useAlerts } from '../features/home/useAlerts'
import MonthlyChecklist from '../features/home/MonthlyChecklist'
import SummaryCard from '../features/home/SummaryCard'
import styles from '../features/home/home.module.css'
import { monthTotals } from '../lib/billing'
import { useYearCollection } from '../lib/db'
import { summarizeYear } from '../lib/ledger'
import { paths, type Expense, type OtherIncome } from '../lib/schema'
import { vatFromPeriod, vatPeriodOf } from '../lib/taxEstimate'
import { addMonths, formatLongToday, formatYM, toYM } from '../lib/dates'

/** UI-01 홈: 인사말 · 알림 배너 · 월 선택 · 요약 카드 · 월간 체크리스트 */
export default function HomePage() {
  const { user } = useAuth()
  // 화면을 연 시점의 오늘 날짜 (렌더마다 바뀌지 않도록 한 번만 계산)
  const [today] = useState(() => new Date())
  const thisMonth = toYM(today)
  const [ym, setYm] = useState(thisMonth)
  const name = user?.displayName?.trim()
  const { billings } = useClients()
  const year = Number(ym.slice(0, 4))
  const expenses = useYearCollection<Expense>(user ? paths.expenses(user.uid) : null, year)
  const incomes = useYearCollection<OtherIncome>(user ? paths.incomes(user.uid) : null, year)
  const yearSum = useMemo(
    () => summarizeYear(year, billings, expenses.data, incomes.data),
    [year, billings, expenses.data, incomes.data],
  )
  const monthIdx = Number(ym.slice(5)) - 1
  const vatPeriod = vatPeriodOf(ym)
  const vatSum = vatPeriod.half === 1 ? yearSum.h1 : yearSum.h2
  const vat = {
    label: `${vatPeriod.half}기`,
    balance: vatFromPeriod(vatSum).balance,
    hasData: vatSum.vatOut > 0 || vatSum.vatIn > 0,
  }
  const monthHasData =
    monthTotals(billings, ym).count > 0 ||
    expenses.data.some((e) => e.ym === ym) ||
    incomes.data.some((i) => i.ym === ym)

  const alerts = useAlerts(user?.uid ?? '', today)

  return (
    <>
      <PageHeader title="홈" description="이번 달 할 일과 다가오는 세무 일정, 매출·경비 요약을 한눈에 봅니다." />
      <div className={styles.greeting}>
        <p className={styles.hello}>안녕하세요{name ? `, ${name}님` : ''}</p>
        <p className={styles.today}>{formatLongToday(today)}</p>
      </div>

      <AlertBanner today={today} items={alerts.items} days={alerts.days} />

      <div className={styles.monthBar}>
        <h2 className={styles.monthLabel} aria-live="polite">
          {formatYM(ym)}
        </h2>
        <div className={styles.monthNav}>
          {ym !== thisMonth && (
            <button type="button" className={styles.thisMonth} onClick={() => setYm(thisMonth)}>
              이번 달
            </button>
          )}
          <button
            type="button"
            className={styles.monthBtn}
            aria-label="이전 달"
            onClick={() => setYm((v) => addMonths(v, -1))}
          >
            <ChevronRightIcon size={20} style={{ transform: 'rotate(180deg)' }} />
          </button>
          <button
            type="button"
            className={styles.monthBtn}
            aria-label="다음 달"
            onClick={() => setYm((v) => addMonths(v, 1))}
          >
            <ChevronRightIcon size={20} />
          </button>
        </div>
      </div>

      <CardGrid>
        <SummaryCard
          ym={ym}
          month={yearSum.months[monthIdx]}
          hasData={monthHasData}
          bars={yearSum.months.map((m, i) => ({ label: `${i + 1}월`, sales: m.sales, expense: m.expense }))}
          vat={vat}
        />
        <HomeBillings ym={ym} />
        {user && <MonthlyChecklist uid={user.uid} ym={ym} />}
      </CardGrid>
    </>
  )
}
