# DevBiz Manager · PRJ-0454

IT 프리랜서 개발자와 1인 개인사업자를 위한 사업 관리 웹앱입니다. 월간 할 일, 세무 일정, 거래처와 월별 청구, 매출·경비 장부, 메일 요청, 세금 추정을 한곳에서 관리합니다.

- 서비스: https://devbiz-manager.vercel.app
- 확인용(미리보기): https://devbiz-manager-preview.vercel.app (Vercel 계정 소유자만 접근 가능)
- 설계 문서: `docs/PRJ-0454_*_v1.1.docx` (기능정의서·UI 설계서·디자인 시스템·API 설계서), 운영 가이드 `docs/운영-가이드.md`

> 세금 계산 결과는 참고용 추정치입니다. 실제 신고는 홈택스나 세무 전문가와 확인해야 합니다.

## 주요 기능

| 탭 | 내용 |
|---|---|
| 홈 | 인사말, 기한이 다가오는 일정(세무 기한·세금계산서·입금 지연·메일 마감), 월간 체크리스트, 이번 달 거래처 청구, 매출·경비 요약과 월별 그래프, 이번 기 부가세 예상 |
| 일정 | 월간 달력, 세무 기한(휴일이면 다음 영업일), 입금 예정일(지급 조건 계산), 메일 마감, 내 일정, 사업 시작 체크리스트 |
| 거래처 | 거래처 등록·상태(검토·진행·종료), 과세 방식(세금계산서 / 3.3%), 계약 체크 10항목, 월별 청구(발행·입금) |
| 장부 | 매출·경비 원장, 1기·2기 부가세 집계, 분류별 경비, 엑셀(.xlsx)·CSV 내려받기, **카드·통장 엑셀 가져오기**(옛 .xls·CSV·HTML 표 포함, 규칙 + AI 분류) |
| 더보기 | 메일 자료 정리(규칙 기반, 원문 미저장), 세금 추정 계산(종합소득세·부가세·월 실수령), 설정·데이터(사업 정보, 알림, 백업·복원, 개인정보 안내, 데이터 삭제·탈퇴) |

화면은 폰(600px 미만: 상단 로고 + 하단 탭), 펼친 폴더블·태블릿(600~1023px: 왼쪽 세로 메뉴), PC(1024px 이상: 왼쪽 메뉴 + 본문 최대 1120px)에 맞춰 바뀝니다.

## 기술 구성

- React 19 + TypeScript + Vite 8, React Router 7, CSS Modules(디자인 토큰)
- Firebase: Authentication(Google 로그인), Cloud Firestore(기기 내 캐시로 오프라인 사용), AI Logic(Gemini, 카드 가맹점 분류 보조), App Check(선택)
- 배포: Vercel(GitHub 연동, main → 본 서비스, 그 외 브랜치 → 미리보기)
- 엑셀: ExcelJS(.xlsx), 자체 BIFF8 리더(옛 .xls)

## 시작하기

```bash
npm ci
cp .env.example .env.local   # Firebase 웹 앱 설정 값 입력
npm run dev                  # 실제 Firebase 연결
npm run dev:mock             # Firebase 없이 메모리 모의 데이터로 실행
```

환경변수 목록과 Firebase·Vercel 설정은 [docs/운영-가이드.md](docs/운영-가이드.md)를 보세요.

## 검사·테스트

| 명령 | 내용 |
|---|---|
| `npm run lint` | 코드 검사(oxlint) |
| `npm run build` | 타입 검사 + 배포 빌드 |
| `npm test` | 단위 테스트(vitest): 청구·세금·부가세·실수령·카드/통장 파싱·옛 xls·지급일·메일 추출 |
| `npm run test:e2e` | 화면 테스트(Playwright, 모의 Firebase) + 접근성 검사(axe, WCAG 2.1 AA) |

PR과 main 반영 때마다 GitHub Actions(`.github/workflows/ci.yml`)가 위 검사를 모두 실행합니다. 화면 테스트 준비: `pip install playwright openpyxl && python -m playwright install chromium`.

실제 폰 브라우저에서만 확인할 수 있는 항목(Google 로그인, 한글 입력, 폰 알림)은 [docs/QA-실기기-확인목록.md](docs/QA-실기기-확인목록.md)로 배포 전에 확인합니다.

## 폴더 구조

```
src/
  components/   공통 UI(카드·목록·폼·토스트), 앱 셸(반응형 내비게이션·알림)
  features/     화면별 구성 요소(home, schedule, clients, billing, ledger, cardImport, more, auth)
  pages/        탭·하위 화면
  lib/          데이터·계산 로직(Firestore 경로, 청구·세금·장부·백업·메일 추출·카드 파싱)
  styles/       디자인 토큰, 전역 스타일
test/
  unit/         단위 테스트
  e2e/          화면·접근성 테스트, 실행 스크립트
  mocks/        Firebase 모의 모듈
  fixtures/     가짜 카드·통장 파일
docs/           설계 문서, 운영 가이드, 실기기 확인 목록
```

## 데이터와 개인정보

- 데이터는 Firestore `users/{uid}` 아래에만 저장되며, 보안 규칙으로 본인만 읽고 쓸 수 있습니다(`firestore.rules`).
- 메일 원문과 카드·통장 원본 파일은 저장하지 않습니다. AI 분류를 누를 때만 가맹점 이름을 Gemini로 보냅니다.
- 백업은 JSON 파일로 내려받고, 합치기 또는 덮어쓰기로 복원합니다. 탈퇴하면 데이터와 로그인 계정을 모두 삭제합니다.

변경 이력은 [CHANGELOG.md](CHANGELOG.md)에 있습니다.
