import { Card, List, ListItem, PageHeader, StatusChip } from '../components/ui'
import { ROADMAP } from '../lib/roadmap'

const STATUS_LABEL = { done: '완료', current: '진행 중', todo: '예정' } as const
const STATUS_TONE = { done: 'success', current: 'info', todo: 'neutral' } as const

export default function HomePage() {
  return (
    <>
      <PageHeader
        eyebrow="UI-01 · 홈"
        title="이번 달 사업 현황"
        description="월간 체크리스트와 거래처 청구 상태가 이곳에 표시됩니다. (3단계에서 구현)"
      />

      <Card title="개발 진행 현황">
        <List>
          {ROADMAP.map((s) => (
            <ListItem
              key={s.no}
              title={`${s.no}단계 · ${s.title}`}
              sub={s.scope}
              aside={<StatusChip tone={STATUS_TONE[s.status]}>{STATUS_LABEL[s.status]}</StatusChip>}
            />
          ))}
        </List>
      </Card>
    </>
  )
}
