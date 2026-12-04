import { useSyncExternalStore } from 'react'

/** CSS 미디어 쿼리 일치 여부를 구독합니다. */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const mql = window.matchMedia(query)
      mql.addEventListener('change', onChange)
      return () => mql.removeEventListener('change', onChange)
    },
    () => window.matchMedia(query).matches,
    () => false,
  )
}

/** 좌측 메뉴·2열 배치가 시작되는 폭 (AppShell 과 동일) */
export const WIDE_QUERY = '(min-width: 600px)'
