import { initializeApp, type FirebaseApp, type FirebaseOptions } from 'firebase/app'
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
const config: FirebaseOptions = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
}

export const REQUIRED_ENV_KEYS = [
  'VITE_FIREBASE_API_KEY',
  'VITE_FIREBASE_AUTH_DOMAIN',
  'VITE_FIREBASE_PROJECT_ID',
  'VITE_FIREBASE_STORAGE_BUCKET',
  'VITE_FIREBASE_MESSAGING_SENDER_ID',
  'VITE_FIREBASE_APP_ID',
] as const

/** 누락된 환경변수 이름 목록 */
export const missingEnvKeys: string[] = REQUIRED_ENV_KEYS.filter((k) => !import.meta.env[k])

export const isFirebaseConfigured = missingEnvKeys.length === 0

export const firebaseProjectId: string | undefined = config.projectId

let app: FirebaseApp | null = null
let auth: Auth | null = null
let db: Firestore | null = null

/** 설정이 없으면 null을 반환해, 키 없이도 앱 셸은 동작하도록 합니다. */
export function getFirebaseApp(): FirebaseApp | null {
  if (!isFirebaseConfigured) return null
  if (!app) app = initializeApp(config)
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
