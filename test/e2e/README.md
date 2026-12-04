# 화면 흐름 테스트 (E2E)

Firebase 메모리 모의(`vite.mock.config.ts`)로 만든 빌드에서 실제 화면을 눌러 보며 확인합니다.

```bash
npm run build:mock
npx vite preview --outDir dist-mock --port 4173 &
pip install playwright && playwright install chromium
BASE_URL=http://localhost:4173 python3 test/e2e/stage4.py   # 거래처
BASE_URL=http://localhost:4173 python3 test/e2e/stage5.py   # 월별 청구
BASE_URL=http://localhost:4173 python3 test/e2e/stage6.py   # 일정
BASE_URL=http://localhost:4173 python3 test/e2e/stage7.py   # 장부
BASE_URL=http://localhost:4173 python3 test/e2e/stage7_import.py   # 카드 내역 가져오기·엑셀 (pip install openpyxl)
BASE_URL=http://localhost:4173 python3 test/e2e/stage8.py   # 메일 정리·세금 계산
BASE_URL=http://localhost:4173 python3 test/e2e/stage9.py   # 설정·백업·복원·알림·탈퇴 (알림 권한 때문에 channel=chromium 사용)
BASE_URL=http://localhost:4173 python3 test/e2e/stage9_mobile.py   # 폰 탈퇴 흐름 (같은 탭 본인 확인)
```

각 스크립트는 통과한 단계마다 `✓`를 출력합니다. 10단계에서 자동 테스트 체계로 정리할 예정입니다.

`test/fixtures` 에는 카드사·은행 내보내기 형식을 흉내 낸 가짜 데이터 파일(일반 xlsx, 부가세용 카드 xlsx, KB형 옛 xls, 통장 거래내역 xls, EUC-KR csv, 웹 표 xls, 손상된 xls)이 있습니다. 실제 카드·계좌 정보는 없습니다.
