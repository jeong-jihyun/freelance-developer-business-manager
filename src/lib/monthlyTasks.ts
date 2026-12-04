/**
 * 월간 반복 업무 기본 항목 (FR-001)
 * id 는 기존 HTML 프로토타입(S.tasks[ym][id])과 동일하게 유지해 9단계 가져오기에서 그대로 매핑합니다.
 */
export type MonthlyTaskItem = {
  id: string
  title: string
  hint?: string
  /** 사용자가 추가한 항목 여부 */
  custom?: boolean
}

export const DEFAULT_MONTHLY_TASKS: MonthlyTaskItem[] = [
  { id: 'inv', title: '세금계산서 발행', hint: '공급월 다음 달 10일까지(월합계) · 지연 시 가산세' },
  { id: 'vat', title: '받은 부가세 별도 적립', hint: '공급가액의 10% · 신고 때까지 전용 계좌에 보관 권장' },
  { id: 'exp', title: '경비 증빙 정리', hint: '사업용 카드 내역·영수증·세금계산서 파일 보관' },
  { id: 'ins', title: '국민연금·건강보험 납부 확인', hint: '자동이체 설정 · 미납 시 연체금 주의' },
  { id: 'up', title: '노란우산공제 납입', hint: '가입한 경우 · 소득공제 한도는 소득 구간별로 다름' },
]

export const CUSTOM_TASK_MAX = 10
export const CUSTOM_TASK_TITLE_MAX = 40
