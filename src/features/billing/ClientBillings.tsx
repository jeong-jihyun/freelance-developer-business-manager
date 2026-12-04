import { useMemo, useState } from 'react'
import { Card } from '../../components/ui'
import { Button } from '../../components/ui/form'
import { billingView, clientTaxMode, type BillingView } from '../../lib/billing'
import { formatYM, toYM, type YM } from '../../lib/dates'
import type { Billing, Client } from '../../lib/schema'
import BillingRow from './BillingRow'
import styles from './billing.module.css'

/** 거래처 상세 > 월별 청구: 이번 달 + 저장된 달(최근순) + 다른 달 추가 */
export default function ClientBillings({ uid, client, billings }: { uid: string; client: Client; billings: Billing[] }) {
  const [thisMonth] = useState(() => toYM(new Date()))
  const [extraMonths, setExtraMonths] = useState<YM[]>([])
  const [pickMonth, setPickMonth] = useState('')

  const rows = useMemo(() => {
    const mine = billings.filter((b) => b.clientId === client.id)
    const months = new Set<YM>([thisMonth, ...mine.map((b) => b.ym), ...extraMonths])
    const out: BillingView[] = []
    for (const ym of [...months].sort().reverse()) {
      const saved = mine.find((b) => b.ym === ym)
      const v =
        billingView(client, ym, saved) ??
        // 기본 금액이 없거나 진행 중이 아닌 거래처도 직접 추가한 달은 0원 예정으로 표시
        (extraMonths.includes(ym) || ym === thisMonth
          ? {
              clientId: client.id,
              ym,
              supplyAmount: 0,
              taxMode: clientTaxMode(client),
              invoiceIssued: false,
              paid: false,
              planned: true,
            }
          : null)
      if (v) out.push(v)
    }
    return out
  }, [billings, client, extraMonths, thisMonth])

  function addMonth() {
    if (!/^\d{4}-\d{2}$/.test(pickMonth)) return
    setExtraMonths((m) => (m.includes(pickMonth) ? m : [...m, pickMonth]))
    setPickMonth('')
  }

  return (
    <Card title="월별 청구">
      {rows.map((v) => (
        <BillingRow key={v.ym} uid={uid} view={v} title={formatYM(v.ym) + (v.ym === thisMonth ? ' (이번 달)' : '')} />
      ))}

      <div className={styles.addMonth}>
        <input
          type="month"
          className={styles.monthInput}
          aria-label="청구 기록을 추가할 월"
          value={pickMonth}
          onChange={(e) => setPickMonth(e.target.value)}
        />
        <Button variant="secondary" onClick={addMonth} disabled={!pickMonth}>
          다른 달 추가
        </Button>
      </div>
      <p className={styles.note}>
        '예정'은 기본 월 공급가액으로 미리 보여주는 값입니다. 확정하거나 금액을 저장하면 매출에 반영됩니다.
        {clientTaxMode(client) === 'withholding'
          ? ' 3.3% 세액은 10원 미만을 버린 참고값입니다.'
          : ' 부가세는 공급가액의 10%로 계산한 참고값입니다.'}
      </p>
    </Card>
  )
}
