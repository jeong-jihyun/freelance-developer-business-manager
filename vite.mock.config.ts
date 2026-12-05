/**
 * 개발·테스트 전용: Firebase 를 메모리 모의 모듈로 바꿔 로그인 없이 화면을 확인합니다.
 * 사용: npm run dev:mock  (배포 빌드에는 포함되지 않음)
 */
import { fileURLToPath } from 'node:url'
import { defineConfig, mergeConfig } from 'vite'
import base from './vite.config'

const mock = (f: string) => fileURLToPath(new URL(`./test/mocks/${f}`, import.meta.url))

export default mergeConfig(
  base,
  defineConfig({
    resolve: {
      alias: [
        { find: /^firebase\/app$/, replacement: mock('firebase-app.ts') },
        { find: /^firebase\/app-check$/, replacement: mock('firebase-app-check.ts') },
        { find: /^firebase\/auth$/, replacement: mock('firebase-auth.ts') },
        { find: /^firebase\/firestore$/, replacement: mock('firebase-firestore.ts') },
        { find: /^firebase\/ai$/, replacement: mock('firebase-ai.ts') },
      ],
    },
    define: {
      'import.meta.env.VITE_FIREBASE_API_KEY': JSON.stringify('mock'),
      'import.meta.env.VITE_FIREBASE_AUTH_DOMAIN': JSON.stringify('mock'),
      'import.meta.env.VITE_FIREBASE_PROJECT_ID': JSON.stringify('mock-project'),
      'import.meta.env.VITE_FIREBASE_STORAGE_BUCKET': JSON.stringify('mock'),
      'import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID': JSON.stringify('mock'),
      'import.meta.env.VITE_FIREBASE_APP_ID': JSON.stringify('mock'),
    },
  }),
)
