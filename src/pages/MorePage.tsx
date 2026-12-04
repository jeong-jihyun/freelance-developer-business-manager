import { useState } from 'react'
import { Link } from 'react-router-dom'
import { CalculatorIcon, ChevronRightIcon, MailIcon, SettingsIcon } from '../components/icons'
import { Card, CardGrid, List, ListItem, PageHeader, StatusChip } from '../components/ui'
import { Button } from '../components/ui/form'
import { useToast } from '../components/ui/Toast'
import { useAuth } from '../features/auth/AuthProvider'
import { runStorageCheck, type StorageCheckResult } from '../lib/db'
import { firebaseProjectId, isFirebaseConfigured, missingEnvKeys } from '../lib/firebase'
import { CURRENT_STAGE, ROADMAP } from '../lib/roadmap'
import { SCHEMA_VERSION } from '../lib/schema'

const STATUS_LABEL = { done: '완료', current: '진행 중', todo: '예정' } as const
const STATUS_TONE = { done: 'success', current: 'info', todo: 'neutral' } as const

const MENUS = [
  { Icon: MailIcon, title: '메일 자료 정리', sub: '메일 붙여넣기 → 요청·마감일·서류 체크', to: '/more/mail' },
  { Icon: CalculatorIcon, title: '세금 추정 계산', sub: '종합소득세 · 부가세 · 월 실수령', to: '/more/tax' },
  { Icon: SettingsIcon, title: '설정·데이터', sub: '사업 정보 · 알림 · 백업·복원 · 개인정보 · 데이터 삭제·탈퇴', to: '/more/settings' },
]

export default function MorePage() {
  const { user, signOut } = useAuth()
  const toast = useToast()
  const [checking, setChecking] = useState(false)
  const [check, setCheck] = useState<StorageCheckResult | null>(null)
  const [confirmSignOut, setConfirmSignOut] = useState(false)

  async function handleCheck() {
    if (!user) return
    setChecking(true)
    const r = await runStorageCheck(user.uid)
    setCheck(r)
    setChecking(false)
    toast.show(r.ok ? '저장 테스트에 성공했습니다.' : r.message, r.ok ? 'success' : 'error')
  }

  return (
    <>
      <PageHeader eyebrow="UI-06~08 · 더보기" title="더보기" description="메일 정리, 세금 계산, 설정 메뉴가 모이는 곳입니다." />

      <CardGrid>
      <Card title="내 계정">
        <List>
          <ListItem
            title={user?.displayName || '이름 없음'}
            sub={user?.email ?? ''}
            aside={<StatusChip tone="success">로그인됨</StatusChip>}
          />
        </List>
        {!confirmSignOut ? (
          <>
            <Button variant="secondary" block onClick={() => setConfirmSignOut(true)} style={{ marginTop: 12 }}>
              로그아웃
            </Button>
            <Link
              to="/more/settings#delete"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                minHeight: 44,
                marginTop: 4,
                fontSize: 13.5,
                color: 'var(--color-muted)',
              }}
            >
              계정 탈퇴·데이터 삭제
            </Link>
          </>
        ) : (
          <div style={{ marginTop: 12 }}>
            <p style={{ margin: '0 0 8px', fontSize: 13, color: 'var(--color-muted)' }}>
              로그아웃할까요? 데이터는 계정에 그대로 남아 있습니다.
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <Button variant="ghost" onClick={() => setConfirmSignOut(false)}>
                취소
              </Button>
              <Button variant="danger" onClick={() => void signOut()}>
                로그아웃
              </Button>
            </div>
          </div>
        )}
      </Card>

      <Card title="메뉴">
        <List>
          {MENUS.map(({ Icon, title, sub, to }) => (
            <ListItem
              key={title}
              to={to}
              title={
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  <Icon size={20} />
                  {title}
                </span>
              }
              sub={sub}
              aside={<ChevronRightIcon size={18} />}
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
            title="데이터 저장 테스트"
            sub={
              check === null
                ? '버튼을 누르면 서버에 쓰고 다시 읽어 확인합니다.'
                : check.ok
                  ? `정상 · 왕복 ${check.ms}ms`
                  : check.message
            }
            aside={
              check === null ? (
                <StatusChip>미확인</StatusChip>
              ) : check.ok ? (
                <StatusChip tone="success">정상</StatusChip>
              ) : (
                <StatusChip tone="danger">실패</StatusChip>
              )
            }
          />
          <ListItem title="앱 버전" sub={`${CURRENT_STAGE}단계 빌드 · 스키마 v${SCHEMA_VERSION} · ${__BUILD_TIME__}`} />
        </List>
        <Button variant="secondary" block loading={checking} onClick={handleCheck} style={{ marginTop: 12 }}>
          {checking ? '확인 중…' : '저장 테스트 실행'}
        </Button>
      </Card>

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
      </CardGrid>
    </>
  )
}
