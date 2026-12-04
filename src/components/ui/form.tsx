import { sameWord } from '../../lib/confirmWord'
import { useId, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from 'react'
import styles from './form.module.css'

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost'
  block?: boolean
  loading?: boolean
}

/** Primary Button: 높이 48px, radius 14px. 상태 default / pressed / disabled / loading */
export function Button({
  variant = 'primary',
  block,
  loading,
  disabled,
  children,
  className,
  type = 'button',
  ...rest
}: ButtonProps) {
  const cls = [styles.button, styles[variant], block ? styles.block : '', className ?? '']
    .filter(Boolean)
    .join(' ')
  return (
    <button type={type} className={cls} disabled={disabled || loading} aria-busy={loading} {...rest}>
      {loading && <span className={styles.spinner} aria-hidden="true" />}
      {children}
    </button>
  )
}

type TextFieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'id'> & {
  label: string
  hint?: ReactNode
  error?: string | null
}

/** Text Field: label 상단, 오류 문구 하단. 색상만으로 오류를 구분하지 않도록 아이콘+문구 병기 */
export function TextField({ label, hint, error, ...rest }: TextFieldProps) {
  const id = useId()
  const hintId = `${id}-hint`
  const errId = `${id}-err`
  const describedBy = [hint ? hintId : '', error ? errId : ''].filter(Boolean).join(' ') || undefined
  return (
    <div className={styles.field}>
      <label className={styles.label} htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        className={styles.input}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        {...rest}
      />
      {hint && !error && (
        <div id={hintId} className={styles.hint}>
          {hint}
        </div>
      )}
      {error && (
        <div id={errId} className={styles.errorText} role="alert">
          {error}
        </div>
      )}
    </div>
  )
}


/**
 * 위험한 작업 확인용 입력칸. 폰 키보드는 마지막 글자를 '조합 중'으로 잡고 있어 onChange 만으로는
 * 값이 늦게 반영될 수 있으므로 조합 종료·포커스 해제 때도 다시 읽습니다.
 */
export function ConfirmField({ word, value, onValue }: { word: string; value: string; onValue: (v: string) => void }) {
  const ok = sameWord(value, word)
  const read = (e: { currentTarget: HTMLInputElement }) => onValue(e.currentTarget.value)
  return (
    <TextField
      label={`확인을 위해 '${word}'를 입력해 주세요`}
      value={value}
      autoComplete="off"
      autoCorrect="off"
      spellCheck={false}
      hint={ok ? '확인되었습니다. 아래 버튼을 누를 수 있습니다.' : `'${word}' 두 글자를 입력하면 아래 버튼이 켜집니다.`}
      onChange={read}
      onInput={read}
      onCompositionEnd={read}
      onBlur={read}
      onKeyUp={read}
    />
  )
}
