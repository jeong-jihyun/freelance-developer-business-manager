import { useState, type FormEvent } from 'react'
import { Button, TextField } from '../../components/ui/form'
import { useToast } from '../../components/ui/Toast'
import { describeFirebaseError } from '../../lib/db'
import { EVENT_MEMO_MAX, EVENT_TITLE_MAX, saveEvent, validateEvent, type EventInput } from '../../lib/events'
import type { CalendarEvent } from '../../lib/schema'
import styles from './schedule.module.css'

type Props = {
  uid: string
  defaultDate: string
  editing?: CalendarEvent
  onDone: (date?: string) => void
}

/** 내 일정 추가·수정 */
export default function EventForm({ uid, defaultDate, editing, onDone }: Props) {
  const toast = useToast()
  const [form, setForm] = useState<EventInput>({
    title: editing?.title ?? '',
    date: editing?.date ?? defaultDate,
    memo: editing?.memo ?? '',
  })
  const [errors, setErrors] = useState<Partial<Record<keyof EventInput, string>>>({})
  const [saving, setSaving] = useState(false)

  const set = (k: keyof EventInput, v: string) => {
    setForm((f) => ({ ...f, [k]: v }))
    if (errors[k]) setErrors((e) => ({ ...e, [k]: undefined }))
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    const errs = validateEvent(form)
    setErrors(errs)
    if (Object.keys(errs).length) return
    setSaving(true)
    try {
      await saveEvent(uid, form, editing)
      toast.show(editing ? '일정을 수정했습니다.' : `'${form.title.trim()}' 일정을 추가했습니다.`, 'success')
      onDone(form.date)
    } catch (err) {
      toast.show(describeFirebaseError(err), 'error')
      setSaving(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate aria-label={editing ? '일정 수정' : '일정 추가'}>
      <TextField
        label="일정 제목 *"
        placeholder="예: 12월 산출물 검수 미팅"
        value={form.title}
        maxLength={EVENT_TITLE_MAX}
        error={errors.title}
        autoFocus
        onChange={(e) => set('title', e.target.value)}
      />
      <TextField
        label="날짜 *"
        type="date"
        value={form.date}
        error={errors.date}
        onChange={(e) => set('date', e.target.value)}
      />
      <label className={styles.label} htmlFor="ev-memo">
        메모
      </label>
      <textarea
        id="ev-memo"
        className={styles.textarea}
        value={form.memo}
        maxLength={EVENT_MEMO_MAX}
        placeholder="장소, 준비물 등"
        onChange={(e) => set('memo', e.target.value)}
      />
      <div className={styles.actions}>
        <Button variant="ghost" onClick={() => onDone()}>
          취소
        </Button>
        <Button type="submit" loading={saving}>
          {editing ? '저장' : '일정 추가'}
        </Button>
      </div>
    </form>
  )
}
