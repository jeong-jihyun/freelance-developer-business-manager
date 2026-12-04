import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Card, StatusChip } from '../../components/ui'
import { Button, TextField } from '../../components/ui/form'
import { useToast } from '../../components/ui/Toast'
import {
  CONTRACT_CHECK_GROUPS,
  CONTRACT_TYPE_LABEL,
  STATUS_LABEL,
  STATUS_TONE,
  contractProgress,
  deleteClientPermanently,
  formatBusinessNo,
  setClientStatus,
  setContractCheck,
  won,
} from '../../lib/clients'
import { TAX_MODE_LABEL, clientTaxMode } from '../../lib/billing'
import { describeFirebaseError } from '../../lib/db'
import type { ClientStatus } from '../../lib/schema'
import homeStyles from '../home/home.module.css'
import ClientBillings from '../billing/ClientBillings'
import BackToList from './BackToList'
import { useClients } from './ClientsContext'
import styles from './clients.module.css'

const STATUSES: ClientStatus[] = ['review', 'active', 'ended']

/** UI-04 거래처 상세: 기본 정보 · 상태 · 계약 체크 · 완전 삭제 */
export default function ClientDetail() {
  const { clientId = '' } = useParams()
  const { clients, billings, loading, uid } = useClients()
  const toast = useToast()
  const navigate = useNavigate()
  const client = clients.find((c) => c.id === clientId)

  const [confirmOpen, setConfirmOpen] = useState(false)
  const [confirmName, setConfirmName] = useState('')
  const [deleting, setDeleting] = useState(false)

  if (loading) return <p style={{ color: 'var(--color-muted)' }}>불러오는 중…</p>
  if (!client) {
    return (
      <>
        <BackToList />
        <Card>
          <p style={{ margin: 0 }}>거래처를 찾을 수 없습니다. 삭제되었거나 주소가 잘못되었습니다.</p>
        </Card>
      </>
    )
  }

  const status = client.status ?? 'active'
  const progress = contractProgress(client)
  const pct = Math.round((progress.done / progress.total) * 100)

  async function changeStatus(s: ClientStatus) {
    if (!client || s === status) return
    try {
      await setClientStatus(uid, client.id, s)
      toast.show(`상태를 '${STATUS_LABEL[s]}'(으)로 바꿨습니다.`, 'success')
    } catch (e) {
      toast.show(describeFirebaseError(e), 'error')
    }
  }

  async function toggleCheck(id: string, v: boolean) {
    if (!client) return
    try {
      await setContractCheck(uid, client.id, id, v)
    } catch (e) {
      toast.show(describeFirebaseError(e), 'error')
    }
  }

  async function removePermanently() {
    if (!client) return
    setDeleting(true)
    try {
      await deleteClientPermanently(uid, client.id)
      toast.show(`'${client.name}' 거래처를 삭제했습니다.`)
      navigate('/clients', { replace: true })
    } catch (e) {
      toast.show(describeFirebaseError(e), 'error')
      setDeleting(false)
    }
  }

  const info: [string, string | undefined][] = [
    ['과세 방식', TAX_MODE_LABEL[clientTaxMode(client)]],
    ['계약 형태', client.contractType ? CONTRACT_TYPE_LABEL[client.contractType] : undefined],
    [
      '계약 기간',
      client.startDate || client.endDate ? `${client.startDate ?? '미정'} ~ ${client.endDate ?? '미정'}` : undefined,
    ],
    [
      clientTaxMode(client) === 'withholding' ? '기본 월 지급액' : '기본 월 공급가액',
      client.defaultSupplyAmount != null
        ? `${won(client.defaultSupplyAmount)} ${clientTaxMode(client) === 'withholding' ? '(세전)' : '(VAT 별도)'}`
        : undefined,
    ],
    ['지급 조건', client.paymentTerms],
    ['사업자등록번호', client.businessNo ? formatBusinessNo(client.businessNo) : undefined],
    ['담당자·메모', client.contactMemo],
  ]

  return (
    <>
      <BackToList />

      <div className={styles.detailHead}>
        <div style={{ minWidth: 0 }}>
          <h2 className={styles.detailName}>{client.name}</h2>
          <div className={styles.detailMeta}>
            <StatusChip tone={STATUS_TONE[status]}>{STATUS_LABEL[status]}</StatusChip>
          </div>
        </div>
        <Button variant="secondary" onClick={() => navigate(`/clients/${client.id}/edit`)}>
          수정
        </Button>
      </div>

      <Card title="상태">
        <div className={styles.segment} role="radiogroup" aria-label="거래처 상태">
          {STATUSES.map((s) => (
            <button
              key={s}
              type="button"
              role="radio"
              aria-checked={status === s}
              className={`${styles.segBtn} ${status === s ? styles.segOn : ''}`}
              onClick={() => void changeStatus(s)}
            >
              {STATUS_LABEL[s]}
            </button>
          ))}
        </div>
        <p style={{ margin: 0, fontSize: 12.5, color: 'var(--color-muted)' }}>
          거래가 끝나면 '거래 종료'로 바꾸세요. 청구·장부 기록은 그대로 보관됩니다.
        </p>
      </Card>

      <Card title="기본 정보">
        <dl className={styles.infoGrid}>
          {info.map(([k, v]) => (
            <div key={k} style={{ display: 'contents' }}>
              <dt>{k}</dt>
              <dd className={k.startsWith('기본 월') ? styles.amount : ''}>
                {v ?? <span style={{ color: '#a3abbb', fontWeight: 400 }}>미입력</span>}
              </dd>
            </div>
          ))}
        </dl>
      </Card>

      <Card title="계약 체크">
        <div className={homeStyles.progressRow}>
          <div
            className={homeStyles.progressBar}
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={progress.total}
            aria-valuenow={progress.done}
            aria-label="계약 체크 진행률"
          >
            <div className={homeStyles.progressFill} style={{ width: `${pct}%` }} />
          </div>
          <span className={homeStyles.progressText}>
            {progress.done}/{progress.total}
          </span>
        </div>
        {CONTRACT_CHECK_GROUPS.map((g) => (
          <div key={g.title}>
            <p className={styles.groupTitle}>{g.title}</p>
            <ul className={homeStyles.checkList}>
              {g.items.map((item) => {
                const on = !!client.contractChecks?.[item.id]
                return (
                  <li key={item.id} className={`${homeStyles.checkRow} ${on ? homeStyles.checked : ''}`}>
                    <label className={homeStyles.checkLabel}>
                      <input
                        type="checkbox"
                        className={homeStyles.checkbox}
                        checked={on}
                        onChange={(e) => void toggleCheck(item.id, e.target.checked)}
                      />
                      <span className={homeStyles.checkTitle}>{item.title}</span>
                    </label>
                  </li>
                )
              })}
            </ul>
          </div>
        ))}
        <p style={{ margin: '8px 0 0', fontSize: 11.5, color: 'var(--color-muted)' }}>
          확인용 체크리스트입니다. 계약 내용의 법적 판단은 전문가와 상의하세요.
        </p>
      </Card>

      <ClientBillings uid={uid} client={client} billings={billings} />

      <section className={styles.dangerZone} aria-label="거래처 완전 삭제">
        <p className={styles.dangerTitle}>거래처 완전 삭제</p>
        <p className={styles.dangerText}>
          거래처와 이 거래처의 월별 청구 기록이 모두 지워지고 매출 합계에서도 빠지며 되돌릴 수 없습니다. 기록을 남기려면 상태를 '거래
          종료'로 바꾸세요.
        </p>
        {!confirmOpen ? (
          <Button variant="danger" block onClick={() => setConfirmOpen(true)}>
            완전 삭제…
          </Button>
        ) : (
          <>
            <TextField
              label={`확인을 위해 거래처명 '${client.name}'을(를) 입력하세요`}
              value={confirmName}
              onChange={(e) => setConfirmName(e.target.value)}
              autoComplete="off"
            />
            <div className={styles.actions}>
              <Button
                variant="ghost"
                onClick={() => {
                  setConfirmOpen(false)
                  setConfirmName('')
                }}
              >
                취소
              </Button>
              <Button
                variant="danger"
                loading={deleting}
                disabled={confirmName.trim() !== client.name.trim()}
                onClick={() => void removePermanently()}
              >
                영구 삭제
              </Button>
            </div>
          </>
        )}
      </section>
    </>
  )
}
