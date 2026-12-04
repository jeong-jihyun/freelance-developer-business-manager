import { initializeApp, type FirebaseApp, type FirebaseOptions } from 'firebase/app'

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

let app: FirebaseApp | null = null

/** 설정이 없으면 null을 반환해, 키 없이도 앱 셸은 동작하도록 합니다. */
export function getFirebaseApp(): FirebaseApp | null {
  if (!isFirebaseConfigured) return null
  if (!app) app = initializeApp(config)
  return app
}

export const firebaseProjectId: string | undefined = config.projectId
