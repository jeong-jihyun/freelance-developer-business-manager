import { CalculatorIcon, MailIcon, SettingsIcon } from '../components/icons'
import { Card, List, ListItem, PageHeader, StatusChip } from '../components/ui'
import { firebaseProjectId, isFirebaseConfigured, missingEnvKeys } from '../lib/firebase'

const MENUS = [
  { Icon: MailIcon, title: '메일 자료 정리', sub: 'UI-06 · 8단계 예정' },
  { Icon: CalculatorIcon, title: '세금 추정 계산', sub: 'UI-07 · 8단계 예정' },
  { Icon: SettingsIcon, title: '설정·데이터', sub: 'UI-08 · 9단계 예정' },
]

export default function MorePage() {
  return (
    <>
      <PageHeader eyebrow="UI-06~08 · 더보기" title="더보기" description="메일 정리, 세금 계산, 설정 메뉴가 모이는 곳입니다." />

      <Card title="메뉴">
        <List>
          {MENUS.map(({ Icon, title, sub }) => (
            <ListItem
              key={title}
              title={
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  <Icon size={20} />
                  {title}
                </span>
              }
              sub={sub}
              aside={<StatusChip>준비 중</StatusChip>}
            />
          ))}
        </List>
      </Card>

      <Card title="시스템 연결 상태">
        <List>
          <ListItem
            title="Firebase 설정"
            sub={
              isFirebaseConfigured
                ? `프로젝트: ${firebaseProjectId}`
                : `누락된 환경변수: ${missingEnvKeys.join(', ')}`
            }
            aside={
              isFirebaseConfigured ? (
                <StatusChip tone="success">설정 완료</StatusChip>
              ) : (
                <StatusChip tone="warning">설정 필요</StatusChip>
              )
            }
          />
          <ListItem
            title="로그인·데이터 저장"
            sub="2단계에서 이메일 매직링크 로그인과 Firestore 저장을 연결합니다."
            aside={<StatusChip>예정</StatusChip>}
          />
          <ListItem title="앱 버전" sub={`1단계 빌드 · ${__BUILD_TIME__}`} />
        </List>
      </Card>
    </>
  )
}
