import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react'
import styles from './form.module.css'

type ToastTone = 'info' | 'success' | 'error'
type ToastItem = { id: number; tone: ToastTone; text: string }
type ToastApi = { show: (text: string, tone?: ToastTone) => void }

const ToastContext = createContext<ToastApi | null>(null)

/** 저장·오류 결과를 잠깐 보여주는 알림 (디자인 시스템 6. 성공/오류 문구) */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([])
  const seq = useRef(0)

  const show = useCallback((text: string, tone: ToastTone = 'info') => {
    const id = ++seq.current
    setItems((list) => [...list.slice(-2), { id, tone, text }])
    window.setTimeout(() => setItems((list) => list.filter((t) => t.id !== id)), tone === 'error' ? 5000 : 2800)
  }, [])

  const api = useMemo(() => ({ show }), [show])

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className={styles.toastRegion} role="status" aria-live="polite">
        {items.map((t) => (
          <div
            key={t.id}
            className={`${styles.toast} ${t.tone === 'error' ? styles.toastError : t.tone === 'success' ? styles.toastSuccess : ''}`}
          >
            {t.text}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export function useToast(): ToastApi {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error('useToast 는 ToastProvider 안에서 사용해야 합니다.')
  return ctx
}
