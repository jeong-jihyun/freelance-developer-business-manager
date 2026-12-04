# 폰(삼성 인터넷 흉내) 탈퇴 흐름: 메뉴 줄 전체 클릭, 한글 키보드 입력, 같은 탭 본인 확인 → 돌아와 한 번 더 확인
import os
from playwright.sync_api import sync_playwright, expect
B = os.environ.get('BASE_URL', 'http://localhost:4173')
UA = ('Mozilla/5.0 (Linux; Android 14; SM-F946N) AppleWebKit/537.36 (KHTML, like Gecko) '
      'SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36')
def step(n): print('✓', n)
with sync_playwright() as p:
    b = p.chromium.launch(); ctx = b.new_context(viewport={'width': 390, 'height': 844}, user_agent=UA, has_touch=True, is_mobile=True)
    pg = ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(B + '/more'); pg.wait_for_timeout(500)
    expect(pg.get_by_text('데이터 삭제·탈퇴', exact=False).first).to_be_visible()
    pg.get_by_text('종합소득세 · 부가세 · 월 실수령').tap()
    expect(pg.get_by_role('heading', name='세금 추정 계산')).to_be_visible(); step('메뉴 줄 전체 탭 → 이동')
    pg.go_back(); pg.wait_for_timeout(300)
    pg.get_by_role('link', name='계정 탈퇴·데이터 삭제').tap(); pg.wait_for_timeout(800)
    assert pg.url.endswith('/more/settings#delete')
    top = pg.evaluate("document.getElementById('delete').getBoundingClientRect().top")
    # 마지막 카드라 페이지 끝까지만 스크롤됨 → 화면 안에 보이면 통과
    assert top < 700, top; expect(pg.get_by_role('button', name='계정 탈퇴')).to_be_in_viewport(); step('계정 탈퇴 링크 → 탈퇴 영역으로 이동')
    pg.get_by_role('button', name='계정 탈퇴').tap()
    dlg = pg.get_by_role('alertdialog', name='계정 탈퇴 확인')
    field = dlg.get_by_label("확인을 위해 '탈퇴'를 입력해 주세요"); field.tap()
    pg.keyboard.type('탈퇴'); pg.wait_for_timeout(200)
    expect(dlg.get_by_role('button', name='탈퇴하기')).to_be_enabled(); step('키보드 입력 → 버튼 켜짐')
    dlg.get_by_role('button', name='탈퇴하기').tap()
    pg.wait_for_load_state('load'); pg.wait_for_timeout(1500)
    cont = pg.get_by_role('alertdialog', name='탈퇴 계속 확인')
    expect(cont).to_be_visible(); step('같은 탭 본인 확인 후 돌아와 계속 여부 확인')
    cont.get_by_role('button', name='탈퇴 완료').tap()
    expect(pg.get_by_role('button', name='Google로 계속하기')).to_be_visible(); step('탈퇴 완료 → 로그인 화면')
    print('errors', errs); b.close()
