import os, json, datetime
from playwright.sync_api import sync_playwright, expect
B = os.environ.get('BASE_URL', 'http://localhost:4173')
def step(n): print('✓', n)
today = datetime.date.today()

with sync_playwright() as p:
    # 알림 권한은 새 headless 모드(channel=chromium)에서만 허용됨
    b = p.chromium.launch(channel='chromium'); ctx = b.new_context(viewport={'width': 390, 'height': 844}, accept_downloads=True)
    ctx.grant_permissions(['notifications'], origin=B)
    pg = ctx.new_page()
    errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    nav = lambda name: pg.get_by_role('navigation').get_by_role('link', name=name, exact=True).click()
    def settings():
        nav('더보기'); pg.get_by_role('link', name='설정·데이터').click(); pg.wait_for_timeout(200)
    def toast(t): expect(pg.get_by_text(t, exact=False).first).to_be_visible()

    # 데이터 준비: 거래처 + 청구 + 경비
    pg.goto(B + '/clients/new')
    pg.get_by_label('업체명 *').fill('네오테크')
    pg.get_by_label('기본 월 공급가액 (원, VAT 별도)').fill('5000000')
    pg.get_by_role('button', name='거래처 추가').click()
    pg.get_by_label('세금계산서 발행').first.check(); pg.wait_for_timeout(200)
    nav('장부'); pg.get_by_role('button', name='+ 경비').click()
    pg.get_by_label('항목명 *').fill('AWS 사용료'); pg.get_by_label('금액 (원, 결제 합계) *').fill('110000')
    pg.get_by_role('button', name='추가', exact=True).click(); pg.wait_for_timeout(300)

    # 사업 정보
    settings()
    pg.get_by_role('radio', name='개인사업자').click()
    pg.get_by_label('상호 (선택)').fill('홍길동 소프트웨어')
    pg.get_by_label('사업 시작일 (선택)').fill('2026-03-02')
    pg.get_by_role('button', name='사업 정보 저장').click(); toast('사업 정보를 저장했습니다.'); step('사업 정보 저장')
    nav('더보기'); pg.get_by_role('link', name='세금 추정 계산').click(); pg.wait_for_timeout(300)
    expect(pg.get_by_role('tab', name='개인사업자')).to_have_attribute('aria-selected', 'true'); step('사업 형태 → 실수령 기본 모드')

    # 알림 범위
    settings()
    pg.get_by_role('radio', name='7일 전부터').click(); toast('7일 전부터 보여 줍니다')
    nav('홈'); pg.wait_for_timeout(300)
    expect(pg.locator('section[aria-label="다가오는 세무 일정"]').get_by_text('7일 이내')).to_be_visible(); step('홈 배너 범위 7일')

    # 폰 알림
    settings()
    pg.get_by_role('button', name='폰 알림 켜기').click(); toast('폰 알림을 켰습니다')
    card = pg.locator('section[aria-label="알림"]')
    expect(card.get_by_text('켜짐', exact=True)).to_be_visible(); step('폰 알림 켜기 (권한 허용)')
    pg.get_by_role('button', name='테스트 알림').click(); pg.wait_for_timeout(500)
    sw = pg.evaluate("navigator.serviceWorker.getRegistration().then(r => !!r)")
    assert sw, 'service worker'; step('서비스 워커 등록·테스트 알림')

    # 백업
    with pg.expect_download() as dl:
        pg.get_by_role('button', name='백업 파일 내려받기').click()
    path = f'/tmp/{dl.value.suggested_filename}'; dl.value.save_as(path)
    data = json.load(open(path, encoding='utf-8'))
    assert data['format'] == 'devbiz-backup' and data['formatVersion'] == 1
    assert len(data['collections']['clients']) == 1 and len(data['collections']['billings']) == 1 and len(data['collections']['expenses']) == 1
    assert data['profile']['businessName'] == '홍길동 소프트웨어' and data['meta']['settings']['alertDays'] == 7
    assert 'createdAt' not in json.dumps(data), 'stamps removed'
    step(f'백업 내려받기 ({dl.value.suggested_filename})')

    # 잘못된 파일
    bad = '/tmp/devbiz-bad.json'; open(bad, 'w').write('{"hello": 1}')
    pg.get_by_label('백업 파일로 복원').set_input_files(bad)
    expect(pg.get_by_text('DevBiz Manager 백업 파일이 아닙니다.')).to_be_visible()
    open(bad, 'w').write('not json')
    pg.get_by_label('백업 파일로 복원').set_input_files(bad)
    expect(pg.get_by_text('JSON 형식이 아닙니다.', exact=False)).to_be_visible(); step('잘못된 파일 거부')
    part = json.loads(json.dumps(data)); part['collections']['expenses'].append({'id': 'x1', 'date': '2026-13', 'name': 'bad', 'amount': -1})
    partial = '/tmp/devbiz-partial.json'; json.dump(part, open(partial, 'w'), ensure_ascii=False)

    # 전체 삭제
    pg.get_by_role('button', name='내 데이터 전체 삭제').click()
    dlg = pg.get_by_role('alertdialog', name='데이터 삭제 확인')
    expect(dlg.get_by_role('button', name='전체 삭제')).to_be_disabled()
    dlg.get_by_label("확인을 위해 '삭제'를 입력해 주세요").fill('삭제')
    dlg.get_by_role('button', name='전체 삭제').click(); toast('내 데이터를 모두 삭제했습니다.')
    nav('거래처'); expect(pg.get_by_text('등록된 거래처가 없습니다.')).to_be_visible(); step('전체 삭제 (확인 입력)')

    # 합치기 복원 (형식 오류 1건 제외)
    settings()
    pg.get_by_label('백업 파일로 복원').set_input_files(partial)
    pv = pg.locator('section[aria-label="복원 미리보기"]')
    expect(pv.get_by_text('1건').first).to_be_visible()
    expect(pg.get_by_text('형식이 맞지 않는 1건은 빼고', exact=False)).to_be_visible(); step('복원 미리보기·문제 행 제외')
    pg.get_by_role('button', name='합쳐서 복원').click(); toast('복원했습니다.')
    nav('거래처'); expect(pg.get_by_role('link', name='네오테크', exact=False).first).to_be_visible()
    nav('장부'); pg.wait_for_timeout(300); expect(pg.get_by_text('AWS 사용료')).to_be_visible(); step('합치기 복원')
    settings(); expect(pg.get_by_label('상호 (선택)')).to_have_value('홍길동 소프트웨어'); step('사업 정보 복원')

    # 덮어쓰기
    nav('거래처'); pg.locator('a[href="/clients/new"]').first.click()
    pg.get_by_label('업체명 *').fill('비사'); pg.get_by_role('button', name='거래처 추가').click(); pg.wait_for_timeout(200)
    settings()
    pg.get_by_label('백업 파일로 복원').set_input_files(path)
    pg.get_by_role('radio', name='덮어쓰기').click()
    expect(pg.get_by_role('button', name='덮어써서 복원')).to_be_disabled()
    pg.get_by_label("확인을 위해 '덮어쓰기'를 입력해 주세요").fill('덮어쓰기')
    pg.get_by_role('button', name='덮어써서 복원').click(); toast('기존 데이터 교체')
    nav('거래처'); pg.wait_for_timeout(200)
    expect(pg.get_by_text('비사')).to_have_count(0); expect(pg.get_by_role('link', name='네오테크', exact=False).first).to_be_visible(); step('덮어쓰기 복원')

    pg.screenshot(path='/tmp/devbiz-s9-phone.png', full_page=True)
    settings(); pg.screenshot(path='/tmp/devbiz-s9-settings.png', full_page=True)

    # 앱을 열 때 하루 한 번 알림 (새로고침 → 7일 이내 세무 일정)
    pg.evaluate("localStorage.removeItem('devbiz-notify-last')")
    pg.goto(B + '/'); pg.wait_for_timeout(3500)
    last = pg.evaluate("localStorage.getItem('devbiz-notify-last')")
    assert last == today.isoformat(), last; step('앱 열 때 하루 한 번 알림')

    # 계정 탈퇴 (PC: 팝업 본인 확인) — 더보기의 링크로 이동, 데이터가 남지 않는지 확인
    nav('거래처'); pg.locator('a[href="/clients/new"]').first.click()
    pg.get_by_label('업체명 *').fill('탈퇴테스트'); pg.get_by_role('button', name='거래처 추가').click(); pg.wait_for_timeout(300)
    count = lambda: pg.evaluate("[...window.__mockStore.keys()].filter(k => k.startsWith('users/demo-user')).length")
    assert count() > 0
    nav('더보기'); pg.get_by_role('link', name='계정 탈퇴·데이터 삭제').click(); pg.wait_for_timeout(600)
    pg.get_by_role('button', name='계정 탈퇴').click()
    dlg = pg.get_by_role('alertdialog', name='계정 탈퇴 확인')
    expect(dlg.get_by_role('button', name='탈퇴하기')).to_be_disabled()
    expect(dlg.get_by_text("'탈퇴' 두 글자를 입력하면")).to_be_visible()
    dlg.get_by_label("확인을 위해 '탈퇴'를 입력해 주세요").fill(' 탈퇴 ')
    expect(dlg.get_by_text('확인되었습니다.')).to_be_visible()
    dlg.get_by_role('button', name='탈퇴하기').click()
    expect(pg.get_by_role('button', name='Google로 계속하기')).to_be_visible()
    assert count() == 0, count(); step('계정 탈퇴 → 데이터 0건·로그인 화면')
    print('scrollWidth', pg.evaluate('document.documentElement.scrollWidth'), 'errors', errs)
    b.close()
