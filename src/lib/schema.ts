/**
 * Firestore 데이터 스키마 v1
 *
 * 모든 데이터는 users/{uid} 아래에만 저장됩니다. (firestore.rules 로 본인만 접근)
 *
 * users/{uid}                              UserProfile
 * users/{uid}/monthlyTasks/{yyyy-mm}       MonthlyTasks        ← 프로토타입 S.tasks[ym]
 * users/{uid}/meta/startChecklist          StartChecklist      ← 프로토타입 S.start
 * users/{uid}/meta/settings                UserSettings        (신규: 사용자 추가 월간 항목 등)
 * users/{uid}/clients/{clientId}           Client              ← 프로토타입 S.clients[] (chk)
 * users/{uid}/billings/{clientId}_{yyyy-mm} Billing            ← 프로토타입 S.clients[].m[ym]
 * users/{uid}/expenses/{expenseId}         Expense             ← 프로토타입 S.exp[]
 * users/{uid}/mailTasks/{mailTaskId}       MailTask            ← 프로토타입 S.mails[]
 * users/{uid}/incomes/{incomeId}           OtherIncome         (신규: 거래처 청구 외 매출)
 * users/{uid}/events/{eventId}             CalendarEvent       (신규: 사용자 일정)
 * users/{uid}/meta/healthcheck             저장 테스트용
 *
 * 금액은 KRW 정수(원), 월은 'YYYY-MM', 날짜는 'YYYY-MM-DD' 문자열. (API 설계서 1. 설계 원칙)
 */
import type { Timestamp } from 'firebase/firestore'

export const SCHEMA_VERSION = 1

/** 'YYYY-MM' */
export type YearMonth = string
/** 'YYYY-MM-DD' */
export type DateString = string

type Stamps = {
  createdAt?: Timestamp
  updatedAt?: Timestamp
}

export type BusinessType = 'freelancer' | 'sole_proprietor'

export type UserProfile = Stamps & {
  schemaVersion: number
  email: string | null
  displayName: string | null
  /** 사업 형태: 프리랜서(3.3%) / 개인사업자 */
  businessType?: BusinessType
  businessName?: string
  /** 사업 개시일 */
  startDate?: DateString
  lastLoginAt?: Timestamp
}

/** 월간 반복 업무 체크 (키: MONTHLY_TASK 항목 id) */
export type MonthlyTasks = Stamps & {
  checks: Record<string, boolean>
}

/** 사업 시작 체크리스트 (키: START_CHECK 항목 id) */
export type StartChecklist = Stamps & {
  checks: Record<string, boolean>
}

/** 사용자 설정 (users/{uid}/meta/settings) */
export type UserSettings = Stamps & {
  /** 사용자가 추가한 월간 반복 업무 */
  customMonthlyTasks?: { id: string; title: string }[]
  /** 카드 내역 가져오기 학습: 정규화한 가맹점명 → 경비 분류 */
  merchantCategories?: Record<string, ExpenseCategory>
  /** 홈 알림 배너 표시 범위(일): 7 / 14 / 30, 기본 30 */
  alertDays?: number
}

export type ClientStatus = 'review' | 'active' | 'ended'
/** 과세 방식: 세금계산서(VAT 10% 별도) / 3.3% 원천징수(사업소득) */
export type TaxMode = 'invoice' | 'withholding'
export type ContractType = 'monthly' | 'project' | 'maintenance' | 'other'

export type Client = Stamps & {
  id: string
  name: string
  /** 상태: 계약 검토 / 진행 중 / 거래 종료 (사용자 직접 선택) */
  status: ClientStatus
  contractType?: ContractType
  /** 과세 방식 (없으면 세금계산서) */
  taxMode?: TaxMode
  /** 계약 기간 */
  startDate?: DateString
  endDate?: DateString
  /** 기본 월 공급가액(원, VAT 별도) — 월별 청구 기본값 */
  defaultSupplyAmount?: number
  /** 지급 조건 (예: 익월 말일) */
  paymentTerms?: string
  /** 사업자등록번호(선택, 숫자 10자리) */
  businessNo?: string
  contactMemo?: string
  /** 원청 통보·계약 체크 (키: CONTRACT_CHECKS 항목 id) */
  contractChecks: Record<string, boolean>
}

export type Billing = Stamps & {
  /** 문서 id = `${clientId}_${ym}` */
  id: string
  clientId: string
  ym: YearMonth
  /** 공급가액(원, VAT 별도). 3.3% 거래처는 세전 지급액 */
  supplyAmount: number
  /** 저장 시점의 과세 방식 */
  taxMode: TaxMode
  /** 적용 VAT 비율 (세금계산서 0.1, 원천징수 0) */
  vatRate: number
  /** 세금계산서 발행 여부 (원천징수 거래처는 사용 안 함) */
  invoiceIssued: boolean
  paid: boolean
  /** 입금일 */
  paidAt?: DateString
}

export type ExpenseCategory =
  | 'equipment'
  | 'software'
  | 'telecom'
  | 'transport'
  | 'meals'
  | 'office'
  | 'education'
  | 'rent'
  | 'insurance'
  | 'other'

export type EvidenceType = 'card' | 'cashReceipt' | 'taxInvoice' | 'other'

/** 경비 (users/{uid}/expenses) — 금액은 결제 합계(원) */
export type Expense = Stamps & {
  id: string
  /** 사용일 YYYY-MM-DD */
  date: DateString
  /** 조회·집계용 YYYY-MM (date 에서 파생) */
  ym: YearMonth
  name: string
  /** 결제 합계(원, 0 초과) */
  amount: number
  category?: ExpenseCategory
  evidence?: EvidenceType
  /** 합계에 부가세 포함 → 매입 부가세 참고 계산(10/110) */
  vatIncluded?: boolean
  memo?: string
  /** 가져오기로 만든 기록 ('card') */
  importedFrom?: 'card'
}

/** 거래처 청구 외 기타 매출 (users/{uid}/incomes) */
export type OtherIncome = Stamps & {
  id: string
  date: DateString
  ym: YearMonth
  name: string
  /** 공급가액(원, VAT 별도, 0 초과) */
  amount: number
  /** 부가세를 별도로 받음(세금계산서 발행) → 공급가액의 10% */
  vatCharged?: boolean
  memo?: string
}

export type MailTaskDoc = { title: string; done: boolean }

export type MailTask = Stamps & {
  id: string
  clientId?: string
  clientName?: string
  title: string
  summary: string
  due?: DateString
  docs: MailTaskDoc[]
  done: boolean
}

export type CalendarEventType = 'tax' | 'billing' | 'payment' | 'custom'

export type CalendarEvent = Stamps & {
  id: string
  title: string
  date: DateString
  type: CalendarEventType
  memo?: string
}

/** 컬렉션 경로 헬퍼 */
export const paths = {
  user: (uid: string) => `users/${uid}`,
  monthlyTasks: (uid: string) => `users/${uid}/monthlyTasks`,
  meta: (uid: string) => `users/${uid}/meta`,
  settings: (uid: string) => `users/${uid}/meta/settings`,
  startChecklist: (uid: string) => `users/${uid}/meta/startChecklist`,
  monthlyTask: (uid: string, ym: YearMonth) => `users/${uid}/monthlyTasks/${ym}`,
  clients: (uid: string) => `users/${uid}/clients`,
  billings: (uid: string) => `users/${uid}/billings`,
  expenses: (uid: string) => `users/${uid}/expenses`,
  incomes: (uid: string) => `users/${uid}/incomes`,
  mailTasks: (uid: string) => `users/${uid}/mailTasks`,
  events: (uid: string) => `users/${uid}/events`,
} as const

export const billingId = (clientId: string, ym: YearMonth) => `${clientId}_${ym}`
