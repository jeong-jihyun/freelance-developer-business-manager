import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { ChevronRightIcon } from '../components/icons'
import { Card, CardGrid, PageHeader, StatusChip } from '../components/ui'
import { Button, ConfirmField, TextField } from '../components/ui/form'
import { sameWord } from '../lib/confirmWord'
import { useToast } from '../components/ui/Toast'
import { useAuth } from '../features/auth/AuthProvider'
import { PartialDeleteError } from '../lib/authErrors'
import { ALERT_DAY_OPTIONS, normalizeAlertDays } from '../features/home/useAlerts'
import ledgerStyles from '../features/ledger/ledger.module.css'
import styles from '../features/more/more.module.css'
import {
  BACKUP_MAX_BYTES,
  BackupError,
  backupFileName,
  countBackup,
  deleteAllData,
  exportBackup,
  parseBackup,
  restoreBackup,
  type ParsedBackup,
  type RestoreMode,
} from '../lib/backup'
import { describeFirebaseError, useDocData } from '../lib/db'
import { getDb } from '../lib/firebase'
import { downloadText } from '../lib/ledger'
import {
  disableNotify,
  enableNotify,
  isNotifyEnabled,
  notifyPermission,
  notifySupport,
  sendTestNotify,
} from '../lib/notify'
import { BUSINESS_NAME_MAX, BUSINESS_TYPE_LABEL, saveProfile, validateProfile, type ProfileInput } from '../lib/profile'
import { paths, type BusinessType, type UserProfile, type UserSettings } from '../lib/schema'
import { doc, serverTimestamp, setDoc } from 'firebase/firestore'

type Danger = null | 'data' | 'account'

/** 사업 정보 입력 (저장된 값으로 처음 한 번 채움) */
function ProfileCard({ uid, profile }: { uid: string; profile: UserProfile | null }) {
  const toast = useToast()
  const [form, setForm] = useState<ProfileInput>({
    businessType: profile?.businessType,
    businessName: profile?.businessName ?? '',
    startDate: profile?.startDate ?? '',
  })
  const [errors, setErrors] = useState<Partial<Record<keyof ProfileInput, string>>>({})
  const [saving, setSaving] = useState(false)

  async function save() {
    const errs = validateProfile(form)
    setErrors(errs)
    if (Object.keys(errs).length) return
    setSaving(true)
    try {
      await saveProfile(uid, form)
      toast.show('사업 정보를 저장했습니다.', 'success')
    } catch (e) {
      toast.show(describeFirebaseError(e), 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card title="내 사업 정보">
      <div className={ledgerStyles.label} id="biz-type-label">
        사업 형태
      </div>
      <div className={styles.seg2} role="radiogroup" aria-labelledby="biz-type-label">
        {(Object.keys(BUSINESS_TYPE_LABEL) as BusinessType[]).map((k) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={form.businessType === k}
            className={`${ledgerStyles.tab} ${form.businessType === k ? ledgerStyles.tabOn : ''}`}
            onClick={() => setForm((f) => ({ ...f, businessType: k }))}
          >
            {k === 'freelancer' ? '프리랜서 (3.3%)' : '개인사업자'}
          </button>
        ))}
      </div>
      <TextField
        label="상호 (선택)"
        placeholder="예: 홍길동 소프트웨어"
        value={form.businessName}
        maxLength={BUSINESS_NAME_MAX}
        error={errors.businessName}
        onChange={(e) => setForm((f) => ({ ...f, businessName: e.target.value }))}
      />
      <TextField
        label="사업 시작일 (선택)"
        type="date"
        value={form.startDate}
        error={errors.startDate}
        hint="프리랜서는 첫 계약 시작일, 개인사업자는 사업자등록증의 개업일"
        onChange={(e) => setForm((f) => ({ ...f, startDate: e.target.value }))}
      />
      <Button block loading={saving} onClick={save}>
        사업 정보 저장
      </Button>
      <p className={ledgerStyles.note}>사업 형태는 세금 계산의 '월 실수령' 기본 모드로 쓰입니다.</p>
    </Card>
  )
}

/** UI-08 설정·데이터: 사업 정보 · 알림 · 백업·복원 · 개인정보 안내 · 데이터 삭제·탈퇴 */
export default function SettingsPage() {
  const { user, deleteAccount, deleteReady, completeDeleteAccount, cancelDeleteAccount } = useAuth()
  const location = useLocation()
  const deleteRef = useRef<HTMLDivElement>(null)
  const uid = user?.uid ?? ''
  const toast = useToast()
  const profile = useDocData<UserProfile>(uid ? paths.user(uid) : null)
  const settings = useDocData<UserSettings>(uid ? paths.settings(uid) : null)
  const alertDays = normalizeAlertDays(settings.data?.alertDays)

  const [notifyOn, setNotifyOn] = useState(() => isNotifyEnabled())
  const support = notifySupport()

  const [exporting, setExporting] = useState(false)
  const [parsed, setParsed] = useState<(ParsedBackup & { name: string }) | null>(null)
  const [fileError, setFileError] = useState<string | null>(null)
  const [mode, setMode] = useState<RestoreMode>('merge')
  const [confirmText, setConfirmText] = useState('')
  const [progress, setProgress] = useState<string | null>(null)

  const [danger, setDanger] = useState<Danger>(null)
  const [dangerText, setDangerText] = useState('')
  const [dangerBusy, setDangerBusy] = useState(false)

  // 더보기의 '계정 탈퇴' 링크(#delete) 또는 본인 확인 후 돌아온 경우 탈퇴 영역으로 이동
  useEffect(() => {
    // 위쪽 카드(사업 정보 등)가 모두 그려진 뒤 이동해야 위치가 밀리지 않음
    if ((location.hash === '#delete' || deleteReady) && !profile.loading && !settings.loading) {
      const t = window.setTimeout(() => deleteRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 150)
      return () => window.clearTimeout(t)
    }
  }, [location.hash, deleteReady, profile.loading, settings.loading])

  function deleteErrorMessage(e: unknown) {
    if (e instanceof PartialDeleteError) return e.message
    const code = (e as { code?: string }).code ?? ''
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request')
      return '확인 창이 닫혀 탈퇴를 취소했습니다. 아무것도 지우지 않았습니다.'
    if (code === 'auth/user-mismatch') return '지금 로그인한 계정과 다른 계정을 선택했습니다. 같은 계정으로 다시 시도해 주세요.'
    if (code === 'auth/requires-recent-login') return '본인 확인 시간이 지났습니다. 탈퇴를 처음부터 다시 진행해 주세요. 아무것도 지우지 않았습니다.'
    return describeFirebaseError(e)
  }

  async function finishAfterReauth() {
    setDangerBusy(true)
    try {
      disableNotify()
      await completeDeleteAccount(async () => {
        await deleteAllData(uid, true)
      })
    } catch (e) {
      toast.show(deleteErrorMessage(e), 'error')
    } finally {
      setDangerBusy(false)
    }
  }

  async function setAlertDays(n: number) {
    const db = getDb()
    if (!db || !uid) return
    try {
      await setDoc(doc(db, paths.settings(uid)), { alertDays: n, updatedAt: serverTimestamp() }, { merge: true })
      toast.show(`홈 알림을 ${n}일 전부터 보여 줍니다.`)
    } catch (e) {
      toast.show(describeFirebaseError(e), 'error')
    }
  }

  async function toggleNotify() {
    if (notifyOn) {
      disableNotify()
      setNotifyOn(false)
      toast.show('이 기기의 폰 알림을 껐습니다.')
      return
    }
    const p = await enableNotify()
    if (p === 'granted') {
      setNotifyOn(true)
      toast.show('폰 알림을 켰습니다. 앱을 열 때 하루 한 번 알려 드립니다.', 'success')
    } else if (p === 'denied') {
      toast.show('알림이 차단되어 있습니다. 브라우저(또는 폰) 설정에서 이 사이트의 알림을 허용해 주세요.', 'error')
    } else {
      toast.show('이 기기에서는 폰 알림을 쓸 수 없습니다. 홈 배너로 알려 드립니다.', 'error')
    }
  }

  async function doExport() {
    setExporting(true)
    try {
      const file = await exportBackup(uid)
      downloadText(backupFileName(), JSON.stringify(file, null, 1), 'application/json;charset=utf-8')
      const total = countBackup(file).reduce((s, c) => s + c.count, 0)
      toast.show(`백업 파일을 내려받았습니다. (${total.toLocaleString('ko-KR')}건)`, 'success')
    } catch (e) {
      toast.show(describeFirebaseError(e), 'error')
    } finally {
      setExporting(false)
    }
  }

  async function pickFile(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]
    e.target.value = ''
    setParsed(null)
    setFileError(null)
    setConfirmText('')
    if (!f) return
    if (f.size > BACKUP_MAX_BYTES) {
      setFileError('파일이 너무 큽니다. (20MB 이하)')
      return
    }
    try {
      setParsed({ ...parseBackup(await f.text()), name: f.name })
    } catch (err) {
      setFileError(err instanceof BackupError ? err.message : '파일을 읽을 수 없습니다.')
    }
  }

  async function doRestore() {
    if (!parsed) return
    if (mode === 'overwrite' && !sameWord(confirmText, '덮어쓰기')) return
    setProgress('준비 중…')
    try {
      const n = await restoreBackup(uid, parsed.file, mode, (d, t) => setProgress(`저장 중… ${d}/${t}`))
      toast.show(`복원했습니다. (${n.toLocaleString('ko-KR')}건${mode === 'overwrite' ? ', 기존 데이터 교체' : ''})`, 'success')
      setParsed(null)
      setConfirmText('')
    } catch (e) {
      toast.show(describeFirebaseError(e), 'error')
    } finally {
      setProgress(null)
    }
  }

  async function doDanger() {
    if (!danger) return
    setDangerBusy(true)
    try {
      if (danger === 'data') {
        await deleteAllData(uid, false)
        toast.show('내 데이터를 모두 삭제했습니다. 로그인 계정은 그대로입니다.', 'success')
        setDanger(null)
        setDangerText('')
      } else {
        disableNotify()
        // 완료되면 로그아웃 상태가 되어 로그인 화면으로 이동. 폰은 Google 본인 확인으로 이동했다가 돌아옴
        await deleteAccount(async () => {
          await deleteAllData(uid, true)
        })
      }
    } catch (e) {
      toast.show(deleteErrorMessage(e), 'error')
    } finally {
      setDangerBusy(false)
    }
  }

  const permission = notifyPermission()
  const notifyStatus =
    support === 'ios-browser'
      ? '아이폰은 Safari 공유 메뉴 → "홈 화면에 추가"로 설치한 앱에서만 알림을 받을 수 있습니다.'
      : support === 'unsupported'
        ? '이 브라우저는 알림을 지원하지 않습니다. 홈 배너로 알려 드립니다.'
        : permission === 'denied'
          ? '알림이 차단되어 있습니다. 브라우저(또는 폰) 설정에서 이 사이트의 알림을 허용해 주세요.'
          : notifyOn
            ? '켜짐 · 앱을 열 때 하루 한 번, 지난 일정과 7일 이내 일정을 최대 3건 알려 드립니다.'
            : '꺼짐 · 켜면 앱을 열 때 하루 한 번 임박한 일정을 알려 드립니다.'

  const dangerWord = danger === 'account' ? '탈퇴' : '삭제'

  return (
    <>
      <Link to="/more" className={styles.back}>
        <ChevronRightIcon size={18} style={{ transform: 'rotate(180deg)' }} />
        더보기
      </Link>
      <PageHeader
        eyebrow="UI-08 · 설정·데이터"
        title="설정·데이터"
        description="사업 정보, 알림, 백업·복원, 개인정보와 데이터 삭제를 관리합니다."
      />

      <CardGrid>
        {uid && !profile.loading && <ProfileCard key={uid} uid={uid} profile={profile.data} />}

        <Card title="알림">
          <div className={ledgerStyles.label} id="alert-days-label">
            홈 알림 배너 표시 범위
          </div>
          <div className={ledgerStyles.tabs} role="radiogroup" aria-labelledby="alert-days-label">
            {ALERT_DAY_OPTIONS.map((n) => (
              <button
                key={n}
                type="button"
                role="radio"
                aria-checked={alertDays === n}
                className={`${ledgerStyles.tab} ${alertDays === n ? ledgerStyles.tabOn : ''}`}
                onClick={() => void setAlertDays(n)}
              >
                {n}일 전부터
              </button>
            ))}
          </div>
          <div className={styles.kv} style={{ borderBottom: 0 }}>
            <span>
              폰 알림 (이 기기)
              <span className={styles.kvSub}>{notifyStatus}</span>
            </span>
            <StatusChip tone={notifyOn ? 'success' : 'neutral'}>{notifyOn ? '켜짐' : '꺼짐'}</StatusChip>
          </div>
          {support === 'supported' && permission !== 'denied' && (
            <div className={ledgerStyles.addRow} style={{ marginTop: 8 }}>
              <Button variant={notifyOn ? 'ghost' : 'primary'} onClick={() => void toggleNotify()}>
                {notifyOn ? '폰 알림 끄기' : '폰 알림 켜기'}
              </Button>
              <Button variant="secondary" disabled={!notifyOn} onClick={() => void sendTestNotify().catch(() => undefined)}>
                테스트 알림
              </Button>
            </div>
          )}
          <p className={ledgerStyles.note}>앱을 열지 않은 날에는 폰 알림이 오지 않습니다.</p>
        </Card>

        <Card title="백업·복원">
          <p className={styles.formula} style={{ margin: '0 0 12px' }}>
            거래처·청구·장부·메일 요청·일정·체크리스트·설정을 JSON 파일 하나로 내려받습니다. 파일에는 거래 금액 등 민감한
            정보가 있으니 안전한 곳에 보관해 주세요.
          </p>
          <Button block variant="secondary" loading={exporting} onClick={doExport}>
            백업 파일 내려받기
          </Button>

          <label className={styles.fileBtn}>
            <input
              type="file"
              accept=".json,application/json"
              aria-label="백업 파일로 복원"
              className="sr-only"
              onChange={pickFile}
            />
            백업 파일 선택해서 복원 (.json)
          </label>
          {fileError && (
            <p role="alert" className={styles.warn} style={{ background: 'var(--color-danger-bg)', color: 'var(--color-danger)' }}>
              {fileError}
            </p>
          )}
          {parsed && (
            <section aria-label="복원 미리보기">
              <div className={styles.result} style={{ marginTop: 0, marginBottom: 12 }}>
                <Kv
                  label="파일"
                  value={parsed.name}
                  sub={parsed.file.exportedAt ? `만든 시각 ${new Date(parsed.file.exportedAt).toLocaleString('ko-KR')}` : undefined}
                />
                {countBackup(parsed.file).map((c) => (
                  <Kv key={c.key} label={c.label} value={`${c.count.toLocaleString('ko-KR')}건`} />
                ))}
              </div>
              {parsed.problems.length > 0 && (
                <p className={styles.warn} role="note">
                  형식이 맞지 않는 {parsed.problems.length}건은 빼고 복원합니다: {parsed.problems.slice(0, 3).join(', ')}
                  {parsed.problems.length > 3 ? ' …' : ''}
                </p>
              )}
              <div className={styles.seg2} role="radiogroup" aria-label="복원 방식">
                {(
                  [
                    ['merge', '합치기'],
                    ['overwrite', '덮어쓰기'],
                  ] as [RestoreMode, string][]
                ).map(([k, label]) => (
                  <button
                    key={k}
                    type="button"
                    role="radio"
                    aria-checked={mode === k}
                    className={`${ledgerStyles.tab} ${mode === k ? ledgerStyles.tabOn : ''}`}
                    onClick={() => setMode(k)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <p className={styles.formula} style={{ margin: '-6px 0 12px' }}>
                {mode === 'merge'
                  ? '지금 데이터는 그대로 두고 백업의 항목을 추가합니다. 같은 항목은 백업 내용으로 바뀝니다.'
                  : '지금 데이터를 모두 지우고 백업 내용으로 바꿉니다. 되돌릴 수 없으니 먼저 현재 데이터를 백업해 두세요.'}
              </p>
              {mode === 'overwrite' && (
                <ConfirmField word="덮어쓰기" value={confirmText} onValue={setConfirmText} />
              )}
              <div className={ledgerStyles.actions}>
                <Button variant="ghost" onClick={() => setParsed(null)}>
                  취소
                </Button>
                <Button
                  variant={mode === 'overwrite' ? 'danger' : 'primary'}
                  loading={!!progress}
                  disabled={mode === 'overwrite' && !sameWord(confirmText, '덮어쓰기')}
                  onClick={doRestore}
                >
                  {progress ?? (mode === 'overwrite' ? '덮어써서 복원' : '합쳐서 복원')}
                </Button>
              </div>
            </section>
          )}
        </Card>

        <Card title="개인정보 안내">
          <ul className={styles.privacyList}>
            <li>
              <b>무엇을 저장하나요?</b> 로그인한 Google 계정의 이름·이메일, 그리고 직접 입력하거나 가져온 거래처·청구·장부·메일
              요청 정리 결과·일정·설정입니다. 메일 원문과 카드·통장 엑셀 원본 파일은 저장하지 않습니다.
            </li>
            <li>
              <b>어디에 저장하나요?</b> Google Firebase(Cloud Firestore)의 내 계정 전용 공간입니다. 앱에서는 보안 규칙으로
              본인만 읽고 쓸 수 있습니다. 다만 서비스 운영자(Firebase 프로젝트 관리자)는 관리 콘솔에서 저장된 데이터에 접근할
              수 있습니다.
            </li>
            <li>
              <b>외부로 보내는 것은?</b> 카드 내역 가져오기에서 'AI로 분류 추천받기'를 누를 때만 가맹점 이름을 Google
              Gemini(Firebase AI Logic)로 보냅니다. 금액·날짜·카드번호는 보내지 않습니다. 무료 등급에서는 보낸 내용이 Google의
              서비스 개선에 쓰일 수 있습니다.
            </li>
            <li>
              <b>메일 정리</b>는 이 기기 안에서 규칙으로만 처리하고 외부로 보내지 않습니다.
            </li>
            <li>
              <b>세금 계산</b> 결과는 참고용이며, 실제 신고나 세무 판단을 대신하지 않습니다.
            </li>
            <li>
              <b>삭제</b>는 아래 버튼으로 언제든 할 수 있습니다. 삭제한 데이터는 되돌릴 수 없습니다.
            </li>
          </ul>
        </Card>

        <div ref={deleteRef} id="delete" style={{ scrollMarginTop: 72 }}>
        <Card title="데이터 삭제·탈퇴">
          {deleteReady ? (
            <section role="alertdialog" aria-label="탈퇴 계속 확인">
              <p className={styles.warn}>
                Google 본인 확인이 끝났습니다. <b>탈퇴를 계속할까요?</b> 모든 데이터와 로그인 계정이 삭제되며 되돌릴 수
                없습니다.
              </p>
              <div className={ledgerStyles.actions}>
                <Button variant="ghost" onClick={cancelDeleteAccount}>
                  취소
                </Button>
                <Button variant="danger" loading={dangerBusy} onClick={finishAfterReauth}>
                  탈퇴 완료
                </Button>
              </div>
            </section>
          ) : !danger ? (
            <div className={ledgerStyles.addRow}>
              <Button variant="secondary" onClick={() => setDanger('data')}>
                내 데이터 전체 삭제
              </Button>
              <Button variant="danger" onClick={() => setDanger('account')}>
                계정 탈퇴
              </Button>
            </div>
          ) : (
            <section role="alertdialog" aria-label={danger === 'account' ? '계정 탈퇴 확인' : '데이터 삭제 확인'}>
              <p className={styles.warn}>
                {danger === 'account'
                  ? '모든 데이터를 지우고 로그인 계정까지 삭제합니다. 보안을 위해 Google 로그인 창이 한 번 더 열립니다.'
                  : '거래처·청구·장부·메일 요청·일정·체크리스트·설정을 모두 지웁니다. 로그인 계정은 남습니다.'}{' '}
                되돌릴 수 없으니 먼저 <b>백업 파일 내려받기</b>를 권장합니다.
              </p>
              <ConfirmField word={dangerWord} value={dangerText} onValue={setDangerText} />
              {danger === 'account' && (
                <p className={styles.formula} style={{ margin: '-6px 0 12px' }}>
                  폰에서는 Google 확인 화면으로 이동했다가 이 화면으로 돌아온 뒤, 한 번 더 확인하고 삭제합니다.
                </p>
              )}
              <div className={ledgerStyles.actions}>
                <Button
                  variant="ghost"
                  onClick={() => {
                    setDanger(null)
                    setDangerText('')
                  }}
                >
                  취소
                </Button>
                <Button variant="danger" loading={dangerBusy} disabled={!sameWord(dangerText, dangerWord)} onClick={doDanger}>
                  {danger === 'account' ? '탈퇴하기' : '전체 삭제'}
                </Button>
              </div>
            </section>
          )}
        </Card>
        </div>
      </CardGrid>
    </>
  )
}

function Kv({ label, sub, value }: { label: string; sub?: string; value: string }) {
  return (
    <div className={styles.kv}>
      <span>
        {label}
        {sub && <span className={styles.kvSub}>{sub}</span>}
      </span>
      <b style={{ whiteSpace: 'normal', textAlign: 'right', overflowWrap: 'anywhere' }}>{value}</b>
    </div>
  )
}
