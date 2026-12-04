// 개발·테스트용 Firebase 모의 모듈 (vite.mock.config.ts 에서만 사용)
export type FirebaseApp = { name: string }
export type FirebaseOptions = Record<string, string | undefined>
export const initializeApp = (): FirebaseApp => ({ name: 'mock' })
