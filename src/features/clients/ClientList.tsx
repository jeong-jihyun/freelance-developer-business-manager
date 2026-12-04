import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { StatusChip } from '../../components/ui'
import { CONTRACT_TYPE_LABEL, STATUS_LABEL, STATUS_TONE, contractProgress, won } from '../../lib/clients'
import type { Client, ClientStatus } from '../../lib/schema'
import { useClients } from './ClientsContext'
import styles from './clients.module.css'

type Filter = 'all' | ClientStatus
const FILTERS: Filter[] = ['all', 'active', 'review', 'ended']
const STATUS_ORDER: Record<ClientStatus, number> = { active: 0, review: 1, ended: 2 }

function subtitle(c: Client) {
  const parts: string[] = []
  if (c.contractType) parts.push(CONTRACT_TYPE_LABEL[c.contractType])
  if (c.defaultSupplyAmount) parts.push(`월 ${won(c.defaultSupplyAmount)}`)
  if (c.taxMode === 'withholding') parts.push('3.3%')
  if (!parts.length && c.paymentTerms) parts.push(c.paymentTerms)
  return parts.join(' · ') || '계약 정보 미입력'
}

/** UI-03 거래처 목록: 검색 · 상태 필터 · 카드 목록 */
export default function ClientList() {
  const { clients, loading, error } = useClients()
  const { clientId } = useParams()
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState<Filter>('all')

  const counts = useMemo(() => {
    const c = { all: clients.length, active: 0, review: 0, ended: 0 }
    clients.forEach((x) => (c[x.status ?? 'active'] += 1))
    return c
  }, [clients])

  const shown = useMemo(() => {
    const term = q.trim().toLowerCase()
    return clients
      .filter((c) => filter === 'all' || (c.status ?? 'active') === filter)
      .filter((c) => !term || c.name.toLowerCase().includes(term) || (c.contactMemo ?? '').toLowerCase().includes(term))
      .sort(
        (a, b) =>
          STATUS_ORDER[a.status ?? 'active'] - STATUS_ORDER[b.status ?? 'active'] || a.name.localeCompare(b.name, 'ko'),
      )
  }, [clients, q, filter])

  return (
    <div>
      <div className={styles.toolbar}>
        <input
          type="search"
          className={styles.search}
          placeholder="거래처명·메모 검색"
          aria-label="거래처 검색"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <Link to="/clients/new" className={styles.addBtn}>
          + 추가
        </Link>
      </div>

      <div className={styles.chips} role="tablist" aria-label="상태별 보기">
        {FILTERS.map((f) => (
          <button
            key={f}
            type="button"
            role="tab"
            aria-selected={filter === f}
            className={`${styles.chip} ${filter === f ? styles.chipOn : ''}`}
            onClick={() => setFilter(f)}
          >
            {f === 'all' ? '전체' : STATUS_LABEL[f]} ({counts[f]})
          </button>
        ))}
      </div>

      {error && <p style={{ color: 'var(--color-danger)', fontSize: 13 }}>{error}</p>}

      {loading ? (
        <p style={{ color: 'var(--color-muted)', fontSize: 13 }}>불러오는 중…</p>
      ) : clients.length === 0 ? (
        <div className={styles.emptyBox}>
          <p style={{ margin: '0 0 6px', fontWeight: 700, color: 'var(--color-brand-900)' }}>
            등록된 거래처가 없습니다.
          </p>
          <p style={{ margin: '0 0 14px', fontSize: 13, color: 'var(--color-muted)' }}>
            원청사를 추가하면 계약 체크와 월별 청구를 관리할 수 있습니다.
          </p>
          <Link to="/clients/new" className={styles.addBtn} style={{ display: 'inline-flex' }}>
            첫 거래처 추가하기
          </Link>
        </div>
      ) : shown.length === 0 ? (
        <p style={{ color: 'var(--color-muted)', fontSize: 13, textAlign: 'center', padding: 24 }}>
          조건에 맞는 거래처가 없습니다.
        </p>
      ) : (
        <ul className={styles.list}>
          {shown.map((c) => {
            const p = contractProgress(c)
            const status = c.status ?? 'active'
            return (
              <li key={c.id} className={status === 'ended' ? styles.ended : ''}>
                <Link
                  to={`/clients/${c.id}`}
                  className={`${styles.item} ${clientId === c.id ? styles.itemActive : ''}`}
                  aria-current={clientId === c.id ? 'page' : undefined}
                >
                  <span className={styles.avatar} aria-hidden="true">
                    {c.name.trim().charAt(0)}
                  </span>
                  <span className={styles.itemMain}>
                    <span className={styles.itemName} style={{ display: 'block' }}>
                      {c.name}
                    </span>
                    <span className={styles.itemSub} style={{ display: 'block' }}>
                      {subtitle(c)}
                    </span>
                  </span>
                  <span className={styles.itemAside}>
                    <StatusChip tone={STATUS_TONE[status]}>{STATUS_LABEL[status]}</StatusChip>
                    <span className={styles.miniProgress}>
                      계약 체크 {p.done}/{p.total}
                    </span>
                  </span>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
