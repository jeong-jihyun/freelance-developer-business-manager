import { Link } from 'react-router-dom'
import type { ReactNode } from 'react'
import styles from './ui.module.css'

export function Card({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className={styles.card} aria-label={title}>
      {title && <h2 className={styles.cardTitle}>{title}</h2>}
      {children}
    </section>
  )
}

export type ChipTone = 'neutral' | 'success' | 'warning' | 'danger' | 'info'

/** Status Chip: 높이 24px, radius 999px. 색만으로 의미를 전달하지 않도록 텍스트 병기 */
export function StatusChip({ tone = 'neutral', children }: { tone?: ChipTone; children: ReactNode }) {
  const toneClass = tone === 'neutral' ? '' : styles[tone]
  return <span className={`${styles.chip} ${toneClass}`}>{children}</span>
}

export function PageHeader({
  eyebrow,
  title,
  description,
}: {
  eyebrow?: string
  title: string
  description?: string
}) {
  return (
    <div className={styles.pageHead}>
      {eyebrow && <p className={styles.eyebrow}>{eyebrow}</p>}
      <h2 className={styles.pageTitle}>{title}</h2>
      {description && <p className={styles.pageDesc}>{description}</p>}
    </div>
  )
}

/** 빈 상태: 다음 행동을 안내 (디자인 시스템 6. 콘텐츠·상태 문구) */
export function EmptyState({
  icon,
  title,
  text,
}: {
  icon: ReactNode
  title: string
  text: string
}) {
  return (
    <div className={styles.empty}>
      <div className={styles.emptyIcon}>{icon}</div>
      <p className={styles.emptyTitle}>{title}</p>
      <p className={styles.emptyText}>{text}</p>
    </div>
  )
}

export function List({ children }: { children: ReactNode }) {
  return <ul className={styles.list}>{children}</ul>
}

export function ListItem({
  title,
  sub,
  aside,
  to,
}: {
  title: ReactNode
  sub?: ReactNode
  aside?: ReactNode
  /** 지정하면 줄 전체가 링크가 됩니다 */
  to?: string
}) {
  const body = (
    <>
      <div className={styles.itemMain}>
        <div className={styles.itemTitle}>{title}</div>
        {sub && <div className={styles.itemSub}>{sub}</div>}
      </div>
      {aside}
    </>
  )
  if (to)
    return (
      <li className={`${styles.listItem} ${styles.listItemLinked}`}>
        <Link to={to} className={styles.itemLink}>
          {body}
        </Link>
      </li>
    )
  return <li className={styles.listItem}>{body}</li>
}

/** 카드 묶음: 넓은 화면(600px 이상)에서 2열로 배치 */
export function CardGrid({ children }: { children: ReactNode }) {
  return <div className={styles.cardGrid}>{children}</div>
}
