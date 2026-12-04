import type { FeedItem } from '../../lib/calendarFeed'
import styles from './schedule.module.css'

/** 일정 종류별 색상 클래스 (입금 지연은 빨강) */
export const kindClass = (f: Pick<FeedItem, 'kind' | 'overdue'>) => styles[`k-${f.overdue ? 'overdue' : f.kind}`]
