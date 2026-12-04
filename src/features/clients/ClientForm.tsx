import { useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Card } from '../../components/ui'
import { Button, TextField } from '../../components/ui/form'
import { useToast } from '../../components/ui/Toast'
import {
  CLIENT_NAME_MAX,
  CONTRACT_TYPE_LABEL,
  MEMO_MAX,
  PAYMENT_TERM_PRESETS,
  STATUS_LABEL,
  createClient,
  digitsOnly,
  formatAmountInput,
  formatBusinessNo,
  isValidBusinessNo,
  updateClient,
  type ClientInput,
} from '../../lib/clients'
import { describeFirebaseError } from '../../lib/db'
import type { Client, ClientStatus, ContractType, TaxMode } from '../../lib/schema'
import { TAX_MODE_LABEL } from '../../lib/billing'
import BackToList from './BackToList'
import { useClients } from './ClientsContext'
import styles from './clients.module.css'

type FormState = {
  name: string
  status: ClientStatus
  contractType: ContractType | ''
  taxMode: TaxMode
  startDate: string
  endDate: string
  amount: string
  paymentTerms: string
  businessNo: string
  contactMemo: string
}

type Errors = Partial<Record<keyof FormState, string>>

function fromClient(c?: Client): FormState {
  return {
    name: c?.name ?? '',
    status: c?.status ?? 'active',
    contractType: c?.contractType ?? '',
    taxMode: c?.taxMode ?? 'invoice',
    startDate: c?.startDate ?? '',
    endDate: c?.endDate ?? '',
    amount: c?.defaultSupplyAmount != null ? c.defaultSupplyAmount.toLocaleString('ko-KR') : '',
    paymentTerms: c?.paymentTerms ?? '',
    businessNo: c?.businessNo ? formatBusinessNo(c.businessNo) : '',
    contactMemo: c?.contactMemo ?? '',
  }
}

/** 기능정의서 3. 입력 항목 및 검증 규칙 */
function validate(f: FormState): Errors {
  const e: Errors = {}
  const name = f.name.trim()
  if (!name) e.name = '업체명을 입력해 주세요.'
  else if (name.length > CLIENT_NAME_MAX) e.name = `업체명은 ${CLIENT_NAME_MAX}자 이내로 입력해 주세요.`
  if (f.startDate && f.endDate && f.endDate < f.startDate) e.endDate = '종료일이 시작일보다 빠릅니다.'
  if (f.businessNo && digitsOnly(f.businessNo).length !== 10) e.businessNo = '사업자등록번호는 숫자 10자리입니다.'
  else if (f.businessNo && !isValidBusinessNo(f.businessNo))
    e.businessNo = '유효하지 않은 사업자등록번호입니다. 번호를 다시 확인해 주세요.'
  if (f.contactMemo.length > MEMO_MAX) e.contactMemo = `메모는 ${MEMO_MAX}자 이내로 입력해 주세요.`
  return e
}

function toInput(f: FormState): ClientInput {
  const amountDigits = digitsOnly(f.amount)
  return {
    name: f.name.trim(),
    status: f.status,
    contractType: f.contractType || undefined,
    taxMode: f.taxMode,
    startDate: f.startDate || undefined,
    endDate: f.endDate || undefined,
    defaultSupplyAmount: amountDigits ? Number(amountDigits) : undefined,
    paymentTerms: f.paymentTerms.trim() || undefined,
    businessNo: f.businessNo ? digitsOnly(f.businessNo) : undefined,
    contactMemo: f.contactMemo.trim() || undefined,
  }
}

/** 거래처 등록·수정 폼 */
export default function ClientForm() {
  const { clientId } = useParams()
  const { clients, loading, uid } = useClients()
  const navigate = useNavigate()
  const toast = useToast()
  const editing = clients.find((c) => c.id === clientId)
  const isEdit = !!clientId

  const [form, setForm] = useState<FormState>(() => fromClient(editing))
  const [loadedId, setLoadedId] = useState<string | undefined>(editing?.id)
  const [errors, setErrors] = useState<Errors>({})
  const [saving, setSaving] = useState(false)

  // 수정 화면에서 데이터가 늦게 도착한 경우 한 번 채움
  if (isEdit && editing && loadedId !== editing.id) {
    setLoadedId(editing.id)
    setForm(fromClient(editing))
  }

  if (isEdit && loading) return <p style={{ color: 'var(--color-muted)' }}>불러오는 중…</p>
  if (isEdit && !editing) return <p>거래처를 찾을 수 없습니다.</p>

  const duplicate = clients.some(
    (c) => c.id !== clientId && c.name.trim() === form.name.trim() && form.name.trim() !== '',
  )

  function set<K extends keyof FormState>(k: K, v: FormState[K]) {
    setForm((f) => ({ ...f, [k]: v }))
    if (errors[k]) setErrors((e) => ({ ...e, [k]: undefined }))
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    const errs = validate(form)
    setErrors(errs)
    if (Object.values(errs).some(Boolean)) {
      toast.show('입력값을 확인해 주세요.', 'error')
      return
    }
    setSaving(true)
    try {
      if (isEdit && editing) {
        await updateClient(uid, editing.id, toInput(form), editing)
        toast.show('거래처 정보를 저장했습니다.', 'success')
        navigate(`/clients/${editing.id}`, { replace: true })
      } else {
        const id = await createClient(uid, toInput(form))
        toast.show(`'${form.name.trim()}' 거래처를 추가했습니다.`, 'success')
        navigate(`/clients/${id}`, { replace: true })
      }
    } catch (err) {
      toast.show(describeFirebaseError(err), 'error')
      setSaving(false)
    }
  }

  return (
    <>
      <BackToList />
      <Card title={isEdit ? '거래처 수정' : '거래처 추가'}>
        <form onSubmit={submit} noValidate>
          <TextField
            label="업체명 *"
            value={form.name}
            maxLength={CLIENT_NAME_MAX}
            placeholder="예: 네오테크"
            error={errors.name}
            onChange={(e) => set('name', e.target.value)}
            autoFocus={!isEdit}
          />
          {duplicate && !errors.name && (
            <p className={styles.warnText} style={{ marginTop: -10, marginBottom: 12 }}>
              ⚠ 같은 이름의 거래처가 이미 있습니다. 저장은 가능합니다.
            </p>
          )}

          <div className={styles.formRow}>
            <div className={styles.field}>
              <label className={styles.fieldLabel} htmlFor="cf-status">
                상태
              </label>
              <select
                id="cf-status"
                className={styles.select}
                value={form.status}
                onChange={(e) => set('status', e.target.value as ClientStatus)}
              >
                {(Object.keys(STATUS_LABEL) as ClientStatus[]).map((s) => (
                  <option key={s} value={s}>
                    {STATUS_LABEL[s]}
                  </option>
                ))}
              </select>
            </div>
            <div className={styles.field}>
              <label className={styles.fieldLabel} htmlFor="cf-type">
                계약 형태
              </label>
              <select
                id="cf-type"
                className={styles.select}
                value={form.contractType}
                onChange={(e) => set('contractType', e.target.value as ContractType | '')}
              >
                <option value="">선택 안 함</option>
                {(Object.keys(CONTRACT_TYPE_LABEL) as ContractType[]).map((t) => (
                  <option key={t} value={t}>
                    {CONTRACT_TYPE_LABEL[t]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className={styles.formRow}>
            <TextField
              label="계약 시작일"
              type="date"
              value={form.startDate}
              onChange={(e) => set('startDate', e.target.value)}
            />
            <TextField
              label="계약 종료일"
              type="date"
              value={form.endDate}
              error={errors.endDate}
              onChange={(e) => set('endDate', e.target.value)}
            />
          </div>

          <div className={styles.field}>
            <span className={styles.fieldLabel} id="cf-taxmode">
              과세 방식
            </span>
            <div className={`${styles.segment} ${styles.segment2}`} role="radiogroup" aria-labelledby="cf-taxmode">
              {(Object.keys(TAX_MODE_LABEL) as TaxMode[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  role="radio"
                  aria-checked={form.taxMode === m}
                  className={`${styles.segBtn} ${form.taxMode === m ? styles.segOn : ''}`}
                  onClick={() => set('taxMode', m)}
                >
                  {TAX_MODE_LABEL[m]}
                </button>
              ))}
            </div>
          </div>

          <TextField
            label={form.taxMode === 'withholding' ? '기본 월 지급액 (원, 세전)' : '기본 월 공급가액 (원, VAT 별도)'}
            inputMode="numeric"
            placeholder="예: 5,500,000"
            value={form.amount}
            hint={
              form.taxMode === 'withholding'
                ? '월별 청구의 기본값입니다. 3.3%(소득세 3% + 지방소득세 0.3%)를 뺀 실수령액이 함께 계산됩니다.'
                : '월별 청구의 기본값입니다. 부가세 10%는 별도로 계산됩니다.'
            }
            onChange={(e) => set('amount', formatAmountInput(e.target.value))}
          />

          <div className={styles.field}>
            <TextField
              label="지급 조건"
              placeholder="예: 익월 말일"
              value={form.paymentTerms}
              maxLength={40}
              onChange={(e) => set('paymentTerms', e.target.value)}
            />
            <div className={styles.presetRow} style={{ marginTop: -8 }}>
              {PAYMENT_TERM_PRESETS.map((p) => (
                <button key={p} type="button" className={styles.preset} onClick={() => set('paymentTerms', p)}>
                  {p}
                </button>
              ))}
            </div>
          </div>

          <TextField
            label="사업자등록번호"
            inputMode="numeric"
            placeholder="000-00-00000"
            value={form.businessNo}
            error={errors.businessNo}
            onChange={(e) => set('businessNo', formatBusinessNo(e.target.value))}
          />

          <div className={styles.field}>
            <label className={styles.fieldLabel} htmlFor="cf-memo">
              담당자·메모
            </label>
            <textarea
              id="cf-memo"
              className={styles.textarea}
              placeholder="예: 김OO 과장 / 세금계산서 수신 메일"
              value={form.contactMemo}
              maxLength={MEMO_MAX}
              onChange={(e) => set('contactMemo', e.target.value)}
            />
            {errors.contactMemo && <p className={styles.warnText}>{errors.contactMemo}</p>}
            <p style={{ margin: '6px 0 0', fontSize: 12, color: 'var(--color-muted)' }}>
              주민등록번호·계좌 비밀번호 같은 민감 정보는 적지 마세요.
            </p>
          </div>

          <div className={styles.formActions}>
            <Button variant="ghost" onClick={() => navigate(isEdit && editing ? `/clients/${editing.id}` : '/clients')}>
              취소
            </Button>
            <Button type="submit" loading={saving}>
              {isEdit ? '저장' : '거래처 추가'}
            </Button>
          </div>
        </form>
      </Card>
    </>
  )
}
