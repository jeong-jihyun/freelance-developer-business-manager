import { Link } from 'react-router-dom'
import { Card } from '../../components/ui'
import { billingView, monthTotals, type BillingView } from '../../lib/billing'
import { won } from '../../lib/clients'
import { formatYM, type YM } from '../../lib/dates'
import { useClients } from '../clients/ClientsContext'
import BillingRow from './BillingRow'
import styles from './billing.module.css'

/** 홈 > 이번 달 거래처 청구: 진행 중 거래처 + 해당 월에 기록이 있는 거래처 */
export default function HomeBillings({ ym }: { ym: YM }) {
  const { uid, clients, billings, loading } = useClients()
  const totals = monthTotals(billings, ym)

  const rows = clients
    .map((c) => ({ client: c, view: billingView(c, ym, billings.find((b) => b.clientId === c.id && b.ym === ym)) }))
    .filter((x): x is { client: (typeof clients)[number]; view: BillingView } => !!x.view)
    .sort((a, b) => Number(a.view.planned) - Number(b.view.planned) || a.client.name.localeCompare(b.client.name, 'ko'))

  return (
    <Card title={`${formatYM(ym)} 거래처 청구`}>
      <div className={styles.totals}>
        <div>
          <div className={styles.totalLabel}>공급가액(확정)</div>
          <div className={styles.totalValue}>{won(totals.supply)}</div>
        </div>
        <div>
          <div className={styles.totalLabel}>세금계산서 발행</div>
          <div className={styles.totalValue}>
            {totals.issuedCount}/{totals.issuedNeeded}
          </div>
        </div>
        <div>
          <div className={styles.totalLabel}>입금 확인</div>
          <div className={styles.totalValue}>
            {totals.paidCount}/{totals.count}
          </div>
        </div>
      </div>

      {loading ? (
        <p style={{ color: 'var(--color-muted)', fontSize: 13 }}>불러오는 중…</p>
      ) : rows.length === 0 ? (
        <p style={{ margin: 0, fontSize: 13.5, color: 'var(--color-muted)' }}>
          {clients.length === 0 ? (
            <>
              등록된 거래처가 없습니다. <Link to="/clients/new">거래처를 추가</Link>하면 월별 청구를 여기서 체크할 수
              있습니다.
            </>
          ) : (
            '이 달에 청구할 거래처가 없습니다. 진행 중인 거래처에 기본 월 공급가액을 넣으면 자동으로 표시됩니다.'
          )}
        </p>
      ) : (
        rows.map(({ client, view }) => (
          <BillingRow
            key={client.id}
            uid={uid}
            view={view}
            title={<Link to={`/clients/${client.id}`}>{client.name}</Link>}
          />
        ))
      )}
    </Card>
  )
}
