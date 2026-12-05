import { initializeApp, type FirebaseApp, type FirebaseOptions } from 'firebase/app'
import { ReCaptchaEnterpriseProvider, initializeAppCheck } from 'firebase/app-check'
import { getAuth, type Auth } from 'firebase/auth'
import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from 'firebase/firestore'

/**
 * Firebase 웹 설정은 Vercel 환경변수(VITE_FIREBASE_*)로 주입합니다.
 * 저장소에는 값을 커밋하지 않습니다. 로컬 개발 시 .env.local 사용 (.env.example 참고).
 */
/**
 * 로그인 결과를 앱과 같은 주소에서 받도록 /__/auth 를 Firebase 로 프록시하는 주소 (vercel.json rewrites).
 * 삼성 인터넷·사파리처럼 다른 주소 간 저장소를 막는 브라우저에서도 로그인이 끊기지 않게 합니다.
 * (Firebase 'redirect-best-practices' Option 3) — Google OAuth 승인 리디렉션 URI 에 각 주소의 /__/auth/handler 등록 필요
 */
export const AUTH_PROXY_HOSTS = ['devbiz-manager.vercel.app', 'devbiz-manager-preview.vercel.app']

const host = typeof window !== 'undefined' ? (window.location?.hostname ?? '') : ''

const config: FirebaseOptions = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: AUTH_PROXY_HOSTS.includes(host) ? host : import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
}

/**
 * 필수 환경변수 → 설정 필드 대응표.
 * 주의: import.meta.env[k] 처럼 동적으로 접근하면 Vite 가 env 객체 전체(Vercel 시스템 변수 포함)를
 * 번들에 넣으므로, 이미 읽어 둔 config 값으로만 검사합니다.
 */
const REQUIRED: [envKey: string, field: keyof FirebaseOptions][] = [
  ['VITE_FIREBASE_API_KEY', 'apiKey'],
  ['VITE_FIREBASE_AUTH_DOMAIN', 'authDomain'],
  ['VITE_FIREBASE_PROJECT_ID', 'projectId'],
  ['VITE_FIREBASE_STORAGE_BUCKET', 'storageBucket'],
  ['VITE_FIREBASE_MESSAGING_SENDER_ID', 'messagingSenderId'],
  ['VITE_FIREBASE_APP_ID', 'appId'],
]

/** 누락된 환경변수 이름 목록 */
export const missingEnvKeys: string[] = REQUIRED.filter(([, f]) => !config[f]).map(([k]) => k)

export const isFirebaseConfigured = missingEnvKeys.length === 0

export const firebaseProjectId: string | undefined = config.projectId

let app: FirebaseApp | null = null
let auth: Auth | null = null
let db: Firestore | null = null

/** 설정이 없으면 null을 반환해, 키 없이도 앱 셸은 동작하도록 합니다. */
/**
 * App Check (reCAPTCHA Enterprise): 이 앱에서 온 요청만 Firestore·AI 를 쓰도록 확인합니다.
 * VITE_APPCHECK_SITE_KEY 가 있을 때만 켜집니다. 사용자에게는 보이지 않습니다(문제 풀기 없음).
 * 콘솔에서 '적용(enforce)'을 켜기 전까지는 모니터링만 되므로 키를 넣어도 기존 사용에 영향이 없습니다.
 */
const APPCHECK_SITE_KEY = import.meta.env.VITE_APPCHECK_SITE_KEY
export const isAppCheckEnabled = !!APPCHECK_SITE_KEY

export function getFirebaseApp(): FirebaseApp | null {
  if (!isFirebaseConfigured) return null
  if (!app) {
    app = initializeApp(config)
    if (APPCHECK_SITE_KEY) {
      // 로컬 개발: 디버그 토큰 사용 (콘솔 App Check > 디버그 토큰 관리에 등록)
      if (import.meta.env.DEV)
        (self as unknown as { FIREBASE_APPCHECK_DEBUG_TOKEN?: boolean }).FIREBASE_APPCHECK_DEBUG_TOKEN = true
      try {
        initializeAppCheck(app, {
          provider: new ReCaptchaEnterpriseProvider(APPCHECK_SITE_KEY),
          isTokenAutoRefreshEnabled: true,
        })
      } catch (e) {
        console.warn('App Check 초기화 실패', e)
      }
    }
  }
  return app
}

export function getFirebaseAuth(): Auth | null {
  const a = getFirebaseApp()
  if (!a) return null
  if (!auth) {
    auth = getAuth(a)
    auth.languageCode = 'ko'
  }
  return auth
}

/**
 * Firestore: 기기 내 영구 캐시를 사용해 오프라인에서도 조회·입력이 가능하고
 * 연결이 복구되면 자동 동기화됩니다. (기능정의서 5. 신뢰성)
 */
export function getDb(): Firestore | null {
  const a = getFirebaseApp()
  if (!a) return null
  if (!db) {
    try {
      db = initializeFirestore(a, {
        localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
      })
    } catch {
      // IndexedDB 를 쓸 수 없는 환경(일부 시크릿 모드 등)은 메모리 캐시로 동작
      db = initializeFirestore(a, {})
    }
  }
  return db
}
