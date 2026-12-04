#!/usr/bin/env bash
# 화면 테스트 전체 실행: 모의 Firebase 빌드 → 로컬 미리보기 서버 → Playwright(Python) 시나리오
# 필요: pip install playwright openpyxl && python -m playwright install chromium
set -euo pipefail
cd "$(dirname "$0")/../.."
npm run build:mock >/dev/null
npx vite preview --outDir dist-mock --port 4173 --strictPort >/tmp/devbiz-preview.log 2>&1 &
SERVER=$!
trap 'kill $SERVER 2>/dev/null || true' EXIT
for i in $(seq 1 30); do curl -sf http://localhost:4173 >/dev/null && break; sleep 1; done
export BASE_URL=http://localhost:4173
FAIL=0
for s in stage4 stage5 stage6 stage7 stage7_import stage8 stage9 stage9_mobile a11y; do
  echo "== $s"
  if ! python3 test/e2e/$s.py; then echo "!! $s 실패"; FAIL=1; fi
done
exit $FAIL
