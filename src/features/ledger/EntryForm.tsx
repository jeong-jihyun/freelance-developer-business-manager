import { useState, type FormEvent } from 'react'
import { Card } from '../../components/ui'
import { Button, TextField } from '../../components/ui/form'
import { useToast } from '../../components/ui/Toast'
import { digitsOnly, formatAmountInput, won } from '../../lib/clients'
import { describeFirebaseError } from '../../lib/db'
import {
  EVIDENCE_LABEL,
  EXPENSE_CATEGORY_LABEL,
  LEDGER_MEMO_MAX,
  LEDGER_NAME_MAX,
  expenseVat,
  incomeVat,
  saveExpense,
  saveIncome,
  validateLedgerEntry,
} from '../../lib/ledger'
import type { EvidenceType, Expense, ExpenseCategory, OtherIncome } from '../../lib/schema'
import homeStyles from '../home/home.module.css'
import styles from './ledger.module.css'

export type EntryTarget = { kind: 'expense'; item?: Expense } | { kind: 'income'; item?: OtherIncome }

type Props = { uid: string; target: EntryTarget; defaultDate: string; onDone: () => void }

/** 경비 / 기타 매출 입력·수정 (기능정의서 3: 항목명 필수, 날짜 유효, 금액 양수) */
export default function EntryForm({ uid, target, defaultDate, onDone }: Props) {
  const toast = useToast()
  const isExpense = target.kind === 'expense'
  const exp = target.kind === 'expense' ? target.item : undefined
  const inc = target.kind === 'income' ? target.item : undefined
  const item = exp ?? inc

  const [date, setDate] = useState(item?.date ?? defaultDate)
  const [name, setName] = useState(item?.name ?? '')
  const [amount, setAmount] = useState(item ? item.amount.toLocaleString('ko-KR') : '')
  const [category, setCategory] = useState<ExpenseCategory | ''>(exp?.category ?? '')
  const [evidence, setEvidence] = useState<EvidenceType | ''>(exp?.evidence ?? '')
  const [vat, setVat] = useState(isExpense ? !!exp?.vatIncluded : !!inc?.vatCharged)
  const [memo, setMemo] = useState(item?.memo ?? '')
  const [errors, setErrors] = useState<Record<string, string | undefined>>({})
  const [saving, setSaving] = useState(false)

  const n = Number(digitsOnly(amount) || 0)
  const vatAmount = isExpense ? expenseVat({ amount: n, vatIncluded: vat }) : incomeVat({ amount: n, vatCharged: vat })

  async function submit(e: FormEvent) {
    e.preventDefault()
    const errs = validateLedgerEntry({ date, name, amount: n, memo })
    setErrors(errs)
    if (Object.keys(errs).length) return
    setSaving(true)
    try {
      if (target.kind === 'expense') {
        await saveExpense(
          uid,
          {
            date,
            name,
            amount: n,
            category: category || undefined,
            evidence: evidence || undefined,
            vatIncluded: vat,
            memo,
          },
          target.item,
        )
      } else {
        await saveIncome(uid, { date, name, amount: n, vatCharged: vat, memo }, target.item)
      }
      toast.show(`${isExpense ? '경비' : '기타 매출'}를 ${item ? '수정' : '저장'}했습니다.`, 'success')
      onDone()
    } catch (err) {
      toast.show(describeFirebaseError(err), 'error')
      setSaving(false)
    }
  }

  const clear = (k: string) => errors[k] && setErrors((x) => ({ ...x, [k]: undefined }))

  return (
    <Card title={`${isExpense ? '경비' : '기타 매출'} ${item ? '수정' : '추가'}`}>
      <form onSubmit={submit} noValidate>
        <div className={styles.formGrid}>
          <TextField
            label="날짜 *"
            type="date"
            value={date}
            error={errors.date}
            onChange={(e) => {
              setDate(e.target.value)
              clear('date')
            }}
          />
          <TextField
            label={isExpense ? '금액 (원, 결제 합계) *' : '공급가액 (원) *'}
            inputMode="numeric"
            placeholder="0"
            value={amount}
            error={errors.amount}
            onChange={(e) => {
              setAmount(formatAmountInput(e.target.value))
              clear('amount')
            }}
          />
        </div>
        <TextField
          label="항목명 *"
          placeholder={isExpense ? '예: AWS 사용료' : '예: 기술 강의료'}
          value={name}
          maxLength={LEDGER_NAME_MAX}
          error={errors.name}
          autoFocus={!item}
          onChange={(e) => {
            setName(e.target.value)
            clear('name')
          }}
        />

        {isExpense && (
          <div className={styles.formGrid}>
            <div className={styles.field}>
              <label className={styles.label} htmlFor="le-cat">
                분류
              </label>
              <select
                id="le-cat"
                className={styles.select}
                value={category}
                onChange={(e) => setCategory(e.target.value as ExpenseCategory | '')}
              >
                <option value="">선택 안 함</option>
                {(Object.keys(EXPENSE_CATEGORY_LABEL) as ExpenseCategory[]).map((k) => (
                  <option key={k} value={k}>
                    {EXPENSE_CATEGORY_LABEL[k]}
                  </option>
                ))}
              </select>
            </div>
            <div className={styles.field}>
              <label className={styles.label} htmlFor="le-ev">
                증빙
              </label>
              <select
                id="le-ev"
                className={styles.select}
                value={evidence}
                onChange={(e) => setEvidence(e.target.value as EvidenceType | '')}
              >
                <option value="">선택 안 함</option>
                {(Object.keys(EVIDENCE_LABEL) as EvidenceType[]).map((k) => (
                  <option key={k} value={k}>
                    {EVIDENCE_LABEL[k]}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        <label className={styles.checkLine}>
          <input
            type="checkbox"
            className={homeStyles.checkbox}
            checked={vat}
            onChange={(e) => setVat(e.target.checked)}
          />
          <span>
            {isExpense ? '금액에 부가세 포함' : '부가세를 별도로 받음 (세금계산서 발행)'}
            <span style={{ display: 'block', fontSize: 12, color: 'var(--color-muted)' }}>
              {isExpense
                ? '세금계산서·카드 등으로 부가세가 구분된 매입이면 체크'
                : '체크하면 공급가액의 10%를 받은 부가세로 집계'}
            </span>
          </span>
        </label>
        {vat && n > 0 && (
          <p className={styles.calcNote}>
            {isExpense
              ? `공급가액 ${won(n - vatAmount)} + 부가세 ${won(vatAmount)} (참고)`
              : `부가세 ${won(vatAmount)} · 합계 ${won(n + vatAmount)} (참고)`}
          </p>
        )}

        <div className={styles.field}>
          <label className={styles.label} htmlFor="le-memo">
            {isExpense ? '증빙 메모' : '메모'}
          </label>
          <textarea
            id="le-memo"
            className={styles.textarea}
            value={memo}
            maxLength={LEDGER_MEMO_MAX}
            placeholder={isExpense ? '예: 영수증 파일명, 사용 목적' : '예: 지급처, 입금일'}
            onChange={(e) => setMemo(e.target.value)}
          />
        </div>

        <div className={styles.actions}>
          <Button variant="ghost" onClick={onDone}>
            취소
          </Button>
          <Button type="submit" loading={saving}>
            {item ? '저장' : '추가'}
          </Button>
        </div>
        {isExpense && (
          <p className={styles.note}>
            필요경비 인정·매입세액 공제 여부는 사업 관련성과 적격증빙에 따라 달라집니다. 신고 전 확인하세요.
          </p>
        )}
      </form>
    </Card>
  )
}
