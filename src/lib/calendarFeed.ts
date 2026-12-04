/**
 * 일정 모아보기 (FR-002): 세무 일정 + 거래처·청구 기반 일정 + 내 일정을 하나의 목록으로
 */
import { calcBilling } from './billing'
import { won } from './clients'
import type { YMD } from './dates'
import { paymentDueDate } from './paymentTerms'
import type { Billing, CalendarEvent, Client, MailTask } from './schema'
import { getAnnualTaxEvents, getMonthlyInvoiceEvent } from './taxCalendar'

export type FeedKind = 'tax' | 'invoice' | 'payDue' | 'paid' | 'contractEnd' | 'mail' | 'custom'

export type FeedItem = {
  id: string
  date: YMD
  kind: FeedKind
  title: string
  sub?: string
  /** 상세로 이동할 경로 */
  link?: string
  /** 내 일정 원본 (수정·삭제용) */
  event?: CalendarEvent
  /** 입금 예정이 지났는데 미입금 */
  overdue?: boolean
}

export const FEED_LABEL: Record<FeedKind, string> = {
  tax: '세무',
  invoice: '세금계산서',
  payDue: '입금 예정',
  paid: '입금 완료',
  contractEnd: '계약 종료',
  mail: '메일 요청',
  custom: '내 일정',
}

const formatYmShort = (ym: string) => `${Number(ym.slice(5))}월분`

type Input = {
  years: number[]
  clients: Client[]
  billings: Billing[]
  events: CalendarEvent[]
  /** 메일 요청 (8단계): 마감일이 있는 진행 중 요청만 표시 */
  mailTasks?: MailTask[]
  today: YMD
}

export function buildFeed({ years, clients, billings, events, mailTasks = [], today }: Input): FeedItem[] {
  const items: FeedItem[] = []
  const clientById = new Map(clients.map((c) => [c.id, c]))

  for (const y of years) {
    for (const e of getAnnualTaxEvents(y)) {
      items.push({
        id: `tax-${e.id}`,
        date: e.date,
        kind: 'tax',
        title: e.title,
        sub: e.detail + (e.date !== e.baseDate ? ' · 휴일로 연장' : ''),
      })
    }
    for (let m = 1; m <= 12; m++) {
      const e = getMonthlyInvoiceEvent(y, m)
      items.push({ id: `inv-${e.id}`, date: e.date, kind: 'invoice', title: e.title, sub: e.detail })
    }
  }

  for (const b of billings) {
    const c = clientById.get(b.clientId)
    if (!c || !b.supplyAmount) continue
    const calc = calcBilling(b.supplyAmount, b.taxMode ?? 'invoice')
    const amount = calc.mode === 'invoice' ? calc.total : calc.net
    if (b.paid && b.paidAt) {
      items.push({
        id: `paid-${b.clientId}-${b.ym}`,
        date: b.paidAt,
        kind: 'paid',
        title: `입금 완료 · ${c.name}`,
        sub: `${formatYmShort(b.ym)} ${won(amount)}`,
        link: `/clients/${c.id}`,
      })
    } else if (!b.paid) {
      const due = paymentDueDate(c.paymentTerms, b.ym)
      if (due) {
        items.push({
          id: `due-${b.clientId}-${b.ym}`,
          date: due,
          kind: 'payDue',
          title: `입금 예정 · ${c.name}`,
          sub: `${formatYmShort(b.ym)} ${won(amount)} · ${c.paymentTerms}`,
          link: `/clients/${c.id}`,
          overdue: due < today,
        })
      }
    }
  }

  for (const c of clients) {
    if (c.endDate) {
      items.push({
        id: `end-${c.id}`,
        date: c.endDate,
        kind: 'contractEnd',
        title: `계약 종료 · ${c.name}`,
        sub: '연장 여부·최종 정산 확인',
        link: `/clients/${c.id}`,
      })
    }
  }

  for (const t of mailTasks) {
    if (t.done || !t.due) continue
    const left = t.docs.filter((d) => !d.done).length
    items.push({
      id: `mail-${t.id}`,
      date: t.due,
      kind: 'mail',
      title: `마감 · ${t.title}`,
      sub: [t.clientName, t.docs.length ? `남은 서류 ${left}/${t.docs.length}` : null].filter(Boolean).join(' · ') || '메일 요청',
      link: '/more/mail',
      overdue: t.due < today,
    })
  }

  for (const e of events) {
    items.push({ id: `ev-${e.id}`, date: e.date, kind: 'custom', title: e.title, sub: e.memo, event: e })
  }

  return items.sort((a, b) => a.date.localeCompare(b.date) || a.kind.localeCompare(b.kind))
}

/** 입금 예정일이 지난 미입금 건 */
export const overduePayments = (feed: FeedItem[]) => feed.filter((f) => f.kind === 'payDue' && f.overdue)

/** 마감이 지난 진행 중 메일 요청 */
export const overdueMails = (feed: FeedItem[]) => feed.filter((f) => f.kind === 'mail' && f.overdue)
