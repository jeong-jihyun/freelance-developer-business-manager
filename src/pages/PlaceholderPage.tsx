import type { ReactNode } from 'react'
import { Card, EmptyState, PageHeader } from '../components/ui'

type Props = {
  eyebrow: string
  title: string
  description: string
  icon: ReactNode
  stageNo: number
  features: string[]
}

/** 1단계: 각 탭의 자리 표시 화면. 해당 단계에서 실제 기능으로 교체됩니다. */
export default function PlaceholderPage({ eyebrow, title, description, icon, stageNo, features }: Props) {
  return (
    <>
      <PageHeader eyebrow={eyebrow} title={title} description={description} />
      <Card>
        <EmptyState
          icon={icon}
          title={`${stageNo}단계에서 구현 예정입니다`}
          text={features.join(' · ')}
        />
      </Card>
    </>
  )
}
