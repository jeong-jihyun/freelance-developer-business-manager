import { useState, type ReactNode } from 'react'
import { StatusChip } from '../../components/ui'
import { Button } from '../../components/ui/form'
import { useToast } from '../../components/ui/Toast'
import { TAX_MODE_SHORT, calcBilling, saveBilling, type BillingPatch, type BillingView } from '../../lib/billing'
import { digitsOnly, formatAmountInput, won } from '../../lib/clients'
import { describeFirebaseError } from '../../lib/db'
import homeStyles from '../home/home.module.css'
import styles from './billing.module.css'

type Props = {
  uid: string
  view: BillingView
  title: ReactNode
}

/** 거래처 1곳 × 1개월 청구 행 (FR-005): 금액 · 세금계산서 발행 · 입금 확인 */
export default function BillingRow({ uid, view, title }: Props) {
  const toast = useToast()
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const calc = calcBilling(view.supplyAmount, view.taxMode)

  async function save(patch: BillingPatch, okMsg?: string) {
    setBusy(true)
    try {
      await saveBilling(uid, view, patch)
      if (okMsg) toast.show(okMsg, 'success')
      return true
    } catch (e) {
      toast.show(e instanceof Error && !('code' in e) ? e.message : describeFirebaseError(e), 'error')
      return false
    } finally {
      setBusy(false)
    }
  }

  function startEdit() {
    setDraft(view.supplyAmount ? view.supplyAmount.toLocaleString('ko-KR') : '')
    setError(null)
    setEditing(true)
  }

  async function submitAmount() {
    const d = digitsOnly(draft)
    if (d === '') {
      setError('0 이상의 금액을 입력해 주세요.')
      return
    }
    const n = Number(d)
    if (await save({ supplyAmount: n }, `${view.ym.replace('-', '년 ')}월 청구 금액을 저장했습니다.`)) setEditing(false)
  }

  return (
    <div className={`${styles.row} ${view.planned ? styles.planned : ''}`}>
      <div className={styles.head}>
        <div className={styles.title}>{title}</div>
        <div className={styles.tags}>
          {view.planned && <StatusChip tone="warning">예정</StatusChip>}
          <StatusChip>{TAX_MODE_SHORT[view.taxMode]}</StatusChip>
        </div>
      </div>

      {calc.mode === 'invoice' ? (
        <div className={styles.amounts}>
          <span className={styles.main}>{won(calc.total)}</span>
          <span>
            공급가 {won(calc.supply)} + 부가세 {won(calc.vat)}
          </span>
        </div>
      ) : (
        <div className={styles.amounts}>
          <span className={styles.main}>{won(calc.net)}</span>
          <span>
            지급 {won(calc.supply)} − 세금 {won(calc.incomeTax + calc.localTax)} (실수령)
          </span>
        </div>
      )}

      {editing ? (
        <div className={styles.editBox}>
          <input
            className={styles.amountInput}
            inputMode="numeric"
            aria-label={calc.mode === 'invoice' ? '공급가액(원)' : '세전 지급액(원)'}
            aria-invalid={error ? true : undefined}
            value={draft}
            autoFocus
            onChange={(e) => {
              setDraft(formatAmountInput(e.target.value))
              setError(null)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void submitAmount()
              if (e.key === 'Escape') setEditing(false)
            }}
          />
          <Button variant="ghost" onClick={() => setEditing(false)} style={{ minHeight: 44 }}>
            취소
          </Button>
          <Button onClick={() => void submitAmount()} loading={busy} style={{ minHeight: 44 }}>
            저장
          </Button>
          {error && (
            <div className={styles.err} role="alert">
              {error}
            </div>
          )}
        </div>
      ) : (
        <div className={styles.controls}>
          {view.taxMode === 'invoice' && (
            <label className={styles.check}>
              <input
                type="checkbox"
                className={homeStyles.checkbox}
                checked={view.invoiceIssued}
                disabled={busy}
                onChange={(e) => void save({ invoiceIssued: e.target.checked })}
              />
              세금계산서 발행
            </label>
          )}
          <label className={styles.check}>
            <input
              type="checkbox"
              className={homeStyles.checkbox}
              checked={view.paid}
              disabled={busy}
              onChange={(e) => void save({ paid: e.target.checked })}
            />
            입금 확인
          </label>
          {view.paid && (
            <input
              type="date"
              className={styles.paidAt}
              aria-label="입금일"
              value={view.paidAt ?? ''}
              onChange={(e) => e.target.value && void save({ paidAt: e.target.value })}
            />
          )}
          <span style={{ flex: 1 }} />
          {view.planned && (
            <button
              type="button"
              className={styles.linkBtn}
              disabled={busy}
              onClick={() => void save({}, '예정 금액으로 확정했습니다.')}
            >
              확정
            </button>
          )}
          <button type="button" className={styles.linkBtn} onClick={startEdit}>
            금액 수정
          </button>
        </div>
      )}
    </div>
  )
}
