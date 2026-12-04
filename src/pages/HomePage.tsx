import { useMemo, useState } from 'react'
import { ChevronRightIcon } from '../components/icons'
import { CardGrid } from '../components/ui'
import { useAuth } from '../features/auth/AuthProvider'
import HomeBillings from '../features/billing/HomeBillings'
import { useClients } from '../features/clients/ClientsContext'
import AlertBanner, { type ExtraAlert } from '../features/home/AlertBanner'
import MonthlyChecklist from '../features/home/MonthlyChecklist'
import SummaryCard from '../features/home/SummaryCard'
import styles from '../features/home/home.module.css'
import { monthTotals, unissuedInvoices } from '../lib/billing'
import { buildFeed, overdueMails, overduePayments } from '../lib/calendarFeed'
import { useCollectionData, useYearCollection } from '../lib/db'
import { summarizeYear } from '../lib/ledger'
import { paths, type Expense, type MailTask, type OtherIncome } from '../lib/schema'
import { vatFromPeriod, vatPeriodOf } from '../lib/taxEstimate'
import { addMonths, formatLongToday, formatYM, toYM, toYMD } from '../lib/dates'
import { getMonthlyInvoiceEvent } from '../lib/taxCalendar'

/** UI-01 홈: 인사말 · 알림 배너 · 월 선택 · 요약 카드 · 월간 체크리스트 */
export default function HomePage() {
  const { user } = useAuth()
  // 화면을 연 시점의 오늘 날짜 (렌더마다 바뀌지 않도록 한 번만 계산)
  const [today] = useState(() => new Date())
  const thisMonth = toYM(today)
  const [ym, setYm] = useState(thisMonth)
  const name = user?.displayName?.trim()
  const { clients, billings } = useClients()
  const year = Number(ym.slice(0, 4))
  const expenses = useYearCollection<Expense>(user ? paths.expenses(user.uid) : null, year)
  const incomes = useYearCollection<OtherIncome>(user ? paths.incomes(user.uid) : null, year)
  const yearSum = useMemo(
    () => summarizeYear(year, billings, expenses.data, incomes.data),
    [year, billings, expenses.data, incomes.data],
  )
  const mailTasks = useCollectionData<MailTask>(user ? paths.mailTasks(user.uid) : null)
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

  // 지난달 공급분 세금계산서 미발행 거래처 → 이번 달 발급 기한까지 알림
  const extraAlerts = useMemo<ExtraAlert[]>(() => {
    const deadline = getMonthlyInvoiceEvent(today.getFullYear(), today.getMonth() + 1).date
    const prevYm = addMonths(thisMonth, -1)
    const unissued = unissuedInvoices(billings, clients, prevYm).map(({ client }) => ({
      id: `unissued-${client.id}-${prevYm}`,
      title: `세금계산서 미발행 · ${client.name}`,
      sub: `${formatYM(prevYm)} 공급분 · 발행 후 거래처 청구에서 체크`,
      date: deadline,
    }))
    // 입금 예정일이 지났는데 입금 확인이 안 된 건 (6단계)
    const todayYmd = toYMD(today)
    const feed = buildFeed({ years: [], clients, billings, events: [], mailTasks: mailTasks.data, today: todayYmd })
    const overdue = overduePayments(feed).map((f) => ({
      id: f.id,
      title: f.title.replace('입금 예정', '입금 지연'),
      sub: f.sub ?? '',
      date: f.date,
    }))
    // 메일 요청 마감: 지난 것 + 30일 이내 (8단계)
    const limit = toYMD(new Date(today.getFullYear(), today.getMonth(), today.getDate() + 30))
    const mails = feed
      .filter((f) => f.kind === 'mail' && f.date <= limit)
      .map((f) => ({
        id: f.id,
        title: overdueMails([f]).length ? f.title.replace('마감 ·', '마감 지남 ·') : f.title,
        sub: f.sub ?? '',
        date: f.date,
      }))
    return [...overdue, ...mails, ...unissued]
  }, [billings, clients, mailTasks.data, thisMonth, today])

  return (
    <>
      <div className={styles.greeting}>
        <p className={styles.hello}>안녕하세요{name ? `, ${name}님` : ''}</p>
        <p className={styles.today}>{formatLongToday(today)}</p>
      </div>

      <AlertBanner today={today} extra={extraAlerts} />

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
