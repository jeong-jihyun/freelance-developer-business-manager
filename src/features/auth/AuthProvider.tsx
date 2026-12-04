import {
  GoogleAuthProvider,
  deleteUser,
  getRedirectResult,
  reauthenticateWithPopup,
  reauthenticateWithRedirect,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut as fbSignOut,
  type User,
} from 'firebase/auth'
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { PartialDeleteError } from '../../lib/authErrors'
import { describeFirebaseError, ensureUserProfile } from '../../lib/db'
import { getFirebaseAuth, isFirebaseConfigured } from '../../lib/firebase'

type AuthState = {
  user: User | null
  /** 최초 로그인 상태 확인 중 */
  initializing: boolean
  /** 로그인 진행 중 */
  signingIn: boolean
  error: string | null
  signInWithGoogle: () => Promise<void>
  signOut: () => Promise<void>
  /**
   * 계정 탈퇴: Google 본인 확인 → wipe(데이터 삭제) → 로그인 계정 삭제
   * 폰에서는 같은 탭으로 Google 에 다녀오므로 'redirect' 를 반환하고, 돌아온 뒤 deleteReady 가 true 가 됩니다.
   */
  deleteAccount: (wipe: () => Promise<void>) => Promise<'done' | 'redirect'>
  /** 폰에서 본인 확인을 마치고 돌아온 상태 (탈퇴 계속 여부를 물어야 함) */
  deleteReady: boolean
  completeDeleteAccount: (wipe: () => Promise<void>) => Promise<void>
  cancelDeleteAccount: () => void
  clearError: () => void
}

const AuthContext = createContext<AuthState | null>(null)

const DELETE_PENDING_KEY = 'devbiz-delete-pending'

function session(k: string, v?: string | null) {
  try {
    if (v === undefined) return sessionStorage.getItem(k)
    if (v === null) sessionStorage.removeItem(k)
    else sessionStorage.setItem(k, v)
  } catch {
    /* 저장소를 쓸 수 없는 환경 */
  }
  return null
}

/** 팝업이 막힌 환경이면 화면 이동(redirect) 방식으로 전환 */
const POPUP_FALLBACK_CODES = new Set([
  'auth/popup-blocked',
  'auth/operation-not-supported-in-this-environment',
])

/** 터치 위주 기기(폰·태블릿) 또는 설치한 앱 창이면 redirect 방식 */
function preferRedirect() {
  if (typeof window === 'undefined') return false
  const mobileUa = /Android|iPhone|iPad|iPod|Mobile|SamsungBrowser/i.test(navigator.userAgent)
  const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false
  const standalone = window.matchMedia?.('(display-mode: standalone)').matches ?? false
  return mobileUa || coarse || standalone
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [initializing, setInitializing] = useState(isFirebaseConfigured)
  const [signingIn, setSigningIn] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [deleteReady, setDeleteReady] = useState(false)

  useEffect(() => {
    const auth = getFirebaseAuth()
    if (!auth) return
    // redirect 방식으로 돌아온 경우 결과(오류) 처리
    getRedirectResult(auth)
      .then((r) => {
        // 탈퇴 본인 확인을 마치고 돌아온 경우
        if (r && r.operationType === 'reauthenticate' && session(DELETE_PENDING_KEY) === r.user.uid) setDeleteReady(true)
      })
      .catch((e) => {
        session(DELETE_PENDING_KEY, null)
        setError(describeFirebaseError(e))
      })
    return onAuthStateChanged(auth, (u) => {
      setUser(u)
      setInitializing(false)
      if (u) {
        ensureUserProfile(u).catch((e) => setError(describeFirebaseError(e)))
      }
    })
  }, [])

  const signInWithGoogle = useCallback(async () => {
    const auth = getFirebaseAuth()
    if (!auth) {
      setError('Firebase 설정이 없어 로그인할 수 없습니다.')
      return
    }
    setError(null)
    setSigningIn(true)
    const provider = new GoogleAuthProvider()
    provider.setCustomParameters({ prompt: 'select_account' })
    try {
      // 폰에서는 팝업이 새 탭으로 열려 결과 전달이 끊기므로 같은 탭에서 이동하는 방식 사용
      if (preferRedirect()) {
        await signInWithRedirect(auth, provider)
        return
      }
      await signInWithPopup(auth, provider)
    } catch (e) {
      const code = (e as { code?: string }).code ?? ''
      if (POPUP_FALLBACK_CODES.has(code)) {
        await signInWithRedirect(auth, provider)
        return
      }
      setError(describeFirebaseError(e))
    } finally {
      setSigningIn(false)
    }
  }, [])

  const signOut = useCallback(async () => {
    const auth = getFirebaseAuth()
    if (auth) await fbSignOut(auth)
  }, [])

  /** 데이터 삭제 → 로그인 계정 삭제 (최근 본인 확인이 끝난 상태에서 호출) */
  const finishDelete = useCallback(async (wipe: () => Promise<void>) => {
    const u = getFirebaseAuth()?.currentUser
    if (!u) throw new Error('로그인 상태가 아닙니다.')
    session(DELETE_PENDING_KEY, null)
    await wipe()
    try {
      await deleteUser(u)
    } catch (e) {
      throw new PartialDeleteError(e)
    }
  }, [])

  const deleteAccount = useCallback(
    async (wipe: () => Promise<void>): Promise<'done' | 'redirect'> => {
      const auth = getFirebaseAuth()
      const u = auth?.currentUser
      if (!auth || !u) throw new Error('로그인 상태가 아닙니다.')
      const provider = new GoogleAuthProvider()
      if (u.email) provider.setCustomParameters({ login_hint: u.email })
      // 보안상 최근 로그인이 필요하므로 먼저 본인 확인 (취소·실패하면 아무것도 지우지 않음)
      const viaRedirect = async () => {
        session(DELETE_PENDING_KEY, u.uid)
        await reauthenticateWithRedirect(u, provider)
        return 'redirect' as const
      }
      if (preferRedirect()) return viaRedirect()
      try {
        await reauthenticateWithPopup(u, provider)
      } catch (e) {
        if (POPUP_FALLBACK_CODES.has((e as { code?: string }).code ?? '')) return viaRedirect()
        throw e
      }
      await finishDelete(wipe)
      return 'done'
    },
    [finishDelete],
  )

  const completeDeleteAccount = useCallback(
    async (wipe: () => Promise<void>) => {
      setDeleteReady(false)
      await finishDelete(wipe)
    },
    [finishDelete],
  )

  const cancelDeleteAccount = useCallback(() => {
    session(DELETE_PENDING_KEY, null)
    setDeleteReady(false)
  }, [])

  const value = useMemo<AuthState>(
    () => ({
      user,
      initializing,
      signingIn,
      error,
      signInWithGoogle,
      signOut,
      deleteAccount,
      deleteReady,
      completeDeleteAccount,
      cancelDeleteAccount,
      clearError: () => setError(null),
    }),
    [
      user,
      initializing,
      signingIn,
      error,
      signInWithGoogle,
      signOut,
      deleteAccount,
      deleteReady,
      completeDeleteAccount,
      cancelDeleteAccount,
    ],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth(): AuthState {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth 는 AuthProvider 안에서 사용해야 합니다.')
  return ctx
}
