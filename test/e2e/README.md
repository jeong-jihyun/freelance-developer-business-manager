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
```

각 스크립트는 통과한 단계마다 `✓`를 출력합니다. 10단계에서 자동 테스트 체계로 정리할 예정입니다.
