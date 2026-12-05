/** 10단계 개발 로드맵 (사용자 컨펌 기준). 단계가 끝날 때마다 status 갱신 */
export type StageStatus = 'done' | 'current' | 'todo'

export type Stage = {
  no: number
  title: string
  scope: string
  status: StageStatus
}

export const CURRENT_STAGE = 10

export const ROADMAP: Stage[] = [
  { no: 1, title: '기반 구축', scope: '기술 스택, 디자인 토큰, 앱 셸(앱바·하단 탭)', status: 'done' },
  { no: 2, title: '데이터 계층·로그인', scope: 'Google 로그인, 저장 스키마, 공통 컴포넌트, 반응형', status: 'done' },
  { no: 3, title: '홈', scope: '이번 달 대시보드, 월간 체크리스트, 알림 배너', status: 'done' },
  { no: 4, title: '거래처', scope: '거래처 목록·상세, 계약 체크', status: 'done' },
  { no: 5, title: '월별 청구', scope: '공급가액·VAT·3.3%, 발행·입금 상태, 홈 매출 연결', status: 'done' },
  { no: 6, title: '일정', scope: '달력, 세무·입금 일정, 내 일정, 사업 시작 체크', status: 'done' },
  { no: 7, title: '장부', scope: '매출·경비 원장, 1·2기 집계, 월별 그래프, 카드 내역 가져오기, 엑셀·CSV', status: 'done' },
  { no: 8, title: '메일·세금', scope: '메일 요청 정리, 세금 추정 계산, 홈 부가세 예상', status: 'done' },
  { no: 9, title: '설정·데이터', scope: '사업 정보, 백업·복원, 개인정보 안내·삭제·탈퇴, 폰 알림', status: 'done' },
  { no: 10, title: '품질·출시', scope: '자동 검사(CI)·접근성·App Check·문서 v1.1·최종 배포', status: 'done' },
]
