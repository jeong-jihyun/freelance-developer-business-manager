/**
 * 계산·파싱 단위 테스트 (npm test). Firebase 는 메모리 모의 모듈로 바꿔 실제 서버에 접속하지 않습니다.
 */
import { defineConfig, mergeConfig } from 'vitest/config'
import mock from './vite.mock.config'

export default mergeConfig(
  mock,
  defineConfig({
    test: {
      include: ['test/unit/**/*.test.ts'],
      environment: 'node',
      setupFiles: ['test/unit/setup.ts'],
    },
  }),
)
