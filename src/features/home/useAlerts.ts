import { useMemo } from 'react'
import { unissuedInvoices } from '../../lib/billing'
import { buildFeed, overdueMails, overduePayments } from '../../lib/calendarFeed'
import { useCollectionData, useDocData } from '../../lib/db'
import { addMonths, formatYM, toYM, toYMD } from '../../lib/dates'
import { paths, type MailTask, type UserSettings } from '../../lib/schema'
import { getMonthlyInvoiceEvent, getUpcomingTaxEvents } from '../../lib/taxCalendar'
import { useClients } from '../clients/ClientsContext'

/** 세무 일정 외에 화면에서 계산해 넣는 알림 (예: 세금계산서 미발행 거래처) */
export type ExtraAlert = { id: string; title: string; sub: string; date: string }
export type AlertItem = { id: string; title: string; detail: string; date: string; baseDate: string }

export const ALERT_DAY_OPTIONS = [7, 14, 30] as const
export const DEFAULT_ALERT_DAYS = 30

export const normalizeAlertDays = (n: unknown) =>
  (ALERT_DAY_OPTIONS as readonly number[]).includes(n as number) ? (n as number) : DEFAULT_ALERT_DAYS

/**
 * 홈 배너·폰 알림 공통 알림 목록 (FR-010)
 * 입금 지연 · 메일 마감(지남 + 범위 이내) · 지난달 세금계산서 미발행 · 세무 일정(범위 이내)
 */
export function useAlerts(uid: string, today: Date) {
  const { clients, billings } = useClients()
  const mailTasks = useCollectionData<MailTask>(uid ? paths.mailTasks(uid) : null)
  const settings = useDocData<UserSettings>(uid ? paths.settings(uid) : null)
  const days = normalizeAlertDays(settings.data?.alertDays)

  const items = useMemo<AlertItem[]>(() => {
    const thisMonth = toYM(today)
    const deadline = getMonthlyInvoiceEvent(today.getFullYear(), today.getMonth() + 1).date
    const prevYm = addMonths(thisMonth, -1)
    const unissued: ExtraAlert[] = unissuedInvoices(billings, clients, prevYm).map(({ client }) => ({
      id: `unissued-${client.id}-${prevYm}`,
      title: `세금계산서 미발행 · ${client.name}`,
      sub: `${formatYM(prevYm)} 공급분 · 발행 후 거래처 청구에서 체크`,
      date: deadline,
    }))
    const todayYmd = toYMD(today)
    const feed = buildFeed({ years: [], clients, billings, events: [], mailTasks: mailTasks.data, today: todayYmd })
    const overdue: ExtraAlert[] = overduePayments(feed).map((f) => ({
      id: f.id,
      title: f.title.replace('입금 예정', '입금 지연'),
      sub: f.sub ?? '',
      date: f.date,
    }))
    const limit = toYMD(new Date(today.getFullYear(), today.getMonth(), today.getDate() + days))
    const mails: ExtraAlert[] = feed
      .filter((f) => f.kind === 'mail' && f.date <= limit)
      .map((f) => ({
        id: f.id,
        title: overdueMails([f]).length ? f.title.replace('마감 ·', '마감 지남 ·') : f.title,
        sub: f.sub ?? '',
        date: f.date,
      }))
    const extra = [...overdue, ...mails, ...unissued].map((x) => ({
      id: x.id,
      title: x.title,
      detail: x.sub,
      date: x.date,
      baseDate: x.date,
    }))
    return [...extra, ...getUpcomingTaxEvents(today, days)].sort((a, b) => a.date.localeCompare(b.date))
  }, [billings, clients, mailTasks.data, today, days])

  return { items, days, loading: settings.loading || mailTasks.loading }
}
