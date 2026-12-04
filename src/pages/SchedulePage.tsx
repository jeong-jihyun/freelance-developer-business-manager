import { useMemo, useState } from 'react'
import { Card, CardGrid, PageHeader } from '../components/ui'
import { Button } from '../components/ui/form'
import { useToast } from '../components/ui/Toast'
import { useAuth } from '../features/auth/AuthProvider'
import { useClients } from '../features/clients/ClientsContext'
import EventForm from '../features/schedule/EventForm'
import FeedList from '../features/schedule/FeedList'
import MonthCalendar from '../features/schedule/MonthCalendar'
import StartChecklist from '../features/schedule/StartChecklist'
import { buildFeed, overdueMails, overduePayments, type FeedItem } from '../lib/calendarFeed'
import { describeFirebaseError, useCollectionData } from '../lib/db'
import { addMonths, formatShortDate, parseYMD, toYM, toYMD, type YMD } from '../lib/dates'
import { deleteEvent } from '../lib/events'
import { paths, type CalendarEvent, type MailTask } from '../lib/schema'

const UPCOMING_DAYS = 30

/** UI-02 일정: 월간 달력 · 선택한 날 · 다가오는 일정 · 내 일정 · 사업 시작 체크 */
export default function SchedulePage() {
  const { user } = useAuth()
  const uid = user?.uid ?? ''
  const toast = useToast()
  const { clients, billings } = useClients()
  const events = useCollectionData<CalendarEvent>(uid ? paths.events(uid) : null)
  const mailTasks = useCollectionData<MailTask>(uid ? paths.mailTasks(uid) : null)

  const [today] = useState(() => toYMD(new Date()))
  const [ym, setYm] = useState(() => today.slice(0, 7))
  const [selected, setSelected] = useState<YMD>(today)
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<CalendarEvent | undefined>()
  const [pendingDelete, setPendingDelete] = useState<CalendarEvent | null>(null)

  const feed = useMemo(() => {
    const y = Number(ym.slice(0, 4))
    const ty = Number(today.slice(0, 4))
    const years = [...new Set([y - 1, y, y + 1, ty, ty + 1])]
    return buildFeed({ years, clients, billings, events: events.data, mailTasks: mailTasks.data, today })
  }, [ym, today, clients, billings, events.data, mailTasks.data])

  const byDate = useMemo(() => {
    const m = new Map<YMD, FeedItem[]>()
    for (const f of feed) m.set(f.date, [...(m.get(f.date) ?? []), f])
    return m
  }, [feed])

  const upcoming = useMemo(() => {
    const end = toYMD(new Date(parseYMD(today).getTime() + UPCOMING_DAYS * 86_400_000))
    return [...overduePayments(feed), ...overdueMails(feed), ...feed.filter((f) => f.date >= today && f.date <= end)]
  }, [feed, today])

  const dayItems = byDate.get(selected) ?? []

  function moveMonth(delta: number | 'today') {
    if (delta === 'today') {
      setYm(today.slice(0, 7))
      setSelected(today)
      return
    }
    const next = addMonths(ym, delta)
    setYm(next)
    setSelected(`${next}-01`)
  }

  function select(d: YMD) {
    setSelected(d)
    if (d.slice(0, 7) !== ym) setYm(toYM(parseYMD(d)))
  }

  async function confirmDelete() {
    if (!pendingDelete) return
    try {
      await deleteEvent(uid, pendingDelete.id)
      toast.show(`'${pendingDelete.title}' 일정을 삭제했습니다.`)
    } catch (e) {
      toast.show(describeFirebaseError(e), 'error')
    } finally {
      setPendingDelete(null)
    }
  }

  return (
    <>
    <PageHeader title="일정" description="세무 기한·세금계산서 발행일·입금 예정일·메일 마감·내 일정을 달력으로 봅니다." />
    <CardGrid>
      <Card>
        <MonthCalendar ym={ym} today={today} selected={selected} byDate={byDate} onSelect={select} onMonth={moveMonth} />
      </Card>

      <Card title={`${formatShortDate(selected)}${selected === today ? ' · 오늘' : ''}`}>
        {formOpen ? (
          <EventForm
            key={editing?.id ?? `new-${selected}`}
            uid={uid}
            defaultDate={selected}
            editing={editing}
            onDone={(date) => {
              setFormOpen(false)
              setEditing(undefined)
              if (date) select(date)
            }}
          />
        ) : (
          <>
            {dayItems.length === 0 ? (
              <p style={{ margin: '0 0 4px', fontSize: 13.5, color: 'var(--color-muted)' }}>이 날 일정이 없습니다.</p>
            ) : (
              <FeedList
                items={dayItems}
                today={today}
                onEdit={(e) => {
                  setEditing(e)
                  setFormOpen(true)
                }}
                onDelete={setPendingDelete}
              />
            )}
            {pendingDelete && (
              <div
                role="alertdialog"
                aria-label="일정 삭제 확인"
                style={{ marginTop: 10, padding: 12, borderRadius: 12, background: 'var(--color-danger-bg)', fontSize: 13 }}
              >
                '{pendingDelete.title}' 일정을 삭제할까요?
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
            <Button
              variant="secondary"
              block
              style={{ marginTop: 12 }}
              onClick={() => {
                setEditing(undefined)
                setFormOpen(true)
              }}
            >
              + 이 날에 일정 추가
            </Button>
          </>
        )}
      </Card>

      <Card title={`다가오는 일정 · ${UPCOMING_DAYS}일`}>
        {upcoming.length === 0 ? (
          <p style={{ margin: 0, fontSize: 13.5, color: 'var(--color-muted)' }}>다가오는 일정이 없습니다.</p>
        ) : (
          <FeedList items={upcoming} today={today} groupByDate showDday />
        )}
        <p style={{ margin: '10px 0 0', fontSize: 11.5, color: 'var(--color-muted)' }}>
          세무 기한은 일반적인 안내입니다. 입금 예정일은 지급 조건(예: 익월 말일)으로 계산한 날짜이며 은행 휴일은
          반영하지 않습니다.
        </p>
      </Card>

      {uid && <StartChecklist uid={uid} />}
    </CardGrid>
    </>
  )
}
