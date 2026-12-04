import os, datetime
from playwright.sync_api import sync_playwright, expect
B = os.environ.get('BASE_URL', 'http://localhost:4173')
def step(n): print('✓', n)
today = datetime.date.today()
due = today + datetime.timedelta(days=5)
MAIL = f"""제목: 12월 산출물 검수 요청

홍길동님 안녕하세요.
ABC시스템 김철수입니다.

12월 정기 검수 일정 안내드립니다. 아래 자료를 {due.month}/{due.day}까지 회신 부탁드립니다.
- 검수 결과서
- 소스 전달 목록
- 테스트 결과 보고서

담당자 연락처: 010-1234-5678
감사합니다."""

with sync_playwright() as p:
    b = p.chromium.launch(); ctx = b.new_context(viewport={'width': 390, 'height': 844}); pg = ctx.new_page()
    errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    nav = lambda name: pg.get_by_role('navigation').get_by_role('link', name=name, exact=True).click()
    pg.goto(B + '/clients/new')
    pg.get_by_label('업체명 *').fill('네오테크')
    pg.get_by_label('기본 월 공급가액 (원, VAT 별도)').fill('5000000')
    pg.get_by_role('button', name='거래처 추가').click()
    pg.get_by_label('세금계산서 발행').first.check(); pg.wait_for_timeout(200)

    # ---- 메일 정리 ----
    nav('더보기'); pg.get_by_role('link', name='메일 자료 정리').click()
    pg.get_by_role('button', name='정리하기').click()
    expect(pg.get_by_text('메일 본문을 입력해 주세요.')).to_be_visible(); step('빈 본문 검증')
    pg.locator('#mail-client').select_option(label='네오테크')
    pg.get_by_label('메일 본문 *').fill(MAIL)
    pg.get_by_role('button', name='정리하기').click()
    expect(pg.get_by_label('요청 제목 *')).to_have_value('12월 산출물 검수 요청'); step('제목 추출')
    expect(pg.get_by_label('마감일')).to_have_value(due.isoformat()); step('마감일 추출')
    expect(pg.get_by_label('서류 1', exact=True)).to_have_value('검수 결과서')
    expect(pg.get_by_label('서류 3', exact=True)).to_have_value('테스트 결과 보고서'); step('서류 3건 추출')
    expect(pg.get_by_text('전화번호로 보이는 값')).to_be_visible()
    assert '010-1234' not in pg.get_by_label('요약').input_value(); step('민감정보 경고·가림')
    pg.get_by_role('button', name='서류 2 삭제').click()
    pg.get_by_role('button', name='+ 서류·할 일 추가').click()
    pg.get_by_label('서류 3', exact=True).fill('견적서')
    pg.get_by_role('button', name='확인하고 저장').click(); pg.wait_for_timeout(300)
    task = pg.get_by_role('article', name='12월 산출물 검수 요청')
    expect(task.get_by_text('D-5')).to_be_visible()
    expect(task.get_by_text('네오테크 ·', exact=False)).to_be_visible()
    expect(task.get_by_text('소스 전달 목록')).to_have_count(0); expect(task.get_by_text('견적서')).to_be_visible(); step('수정 후 저장·목록')
    expect(pg.get_by_label('메일 본문 *')).to_have_value(''); step('원문 비움(저장 안 함)')
    task.get_by_text('검수 결과서').click(); pg.wait_for_timeout(200)
    expect(task.get_by_text('서류 1/3')).to_be_visible(); step('서류 체크 진행률')

    nav('홈'); pg.wait_for_timeout(300)
    expect(pg.locator('section[aria-label="다가오는 세무 일정"]').get_by_text('마감 · 12월 산출물 검수 요청')).to_be_visible(); step('홈 알림에 메일 마감')
    nav('일정'); pg.wait_for_timeout(300)
    expect(pg.get_by_role('link', name='마감 · 12월 산출물 검수 요청').first).to_be_visible(); step('일정 탭에 메일 마감')

    nav('더보기'); pg.get_by_role('link', name='메일 자료 정리').click()
    task = pg.get_by_role('article', name='12월 산출물 검수 요청')
    task.get_by_role('button', name='수정').click()
    pg.get_by_label('요청 제목 *').fill('12월 검수 요청'); pg.get_by_role('button', name='수정 저장').click(); pg.wait_for_timeout(300)
    task = pg.get_by_role('article', name='12월 검수 요청')
    expect(task).to_be_visible(); expect(task.get_by_text('서류 1/3')).to_be_visible(); step('수정(체크 유지)')
    task.get_by_role('button', name='처리 완료').click(); pg.wait_for_timeout(200)
    expect(pg.get_by_text('정리한 요청이 없습니다')).to_be_visible()
    pg.get_by_role('tab', name='완료').click()
    task = pg.get_by_role('article', name='12월 검수 요청'); expect(task.get_by_text('완료', exact=True)).to_be_visible(); step('처리 완료·필터')
    task.get_by_role('button', name='삭제').click(); task.get_by_role('button', name='삭제').click(); pg.wait_for_timeout(200)
    expect(pg.get_by_text('완료한 요청이 없습니다')).to_be_visible(); step('삭제(확인)')

    # ---- 세금 계산 ----
    nav('더보기'); pg.get_by_role('link', name='세금 추정 계산').click(); pg.wait_for_timeout(300)
    expect(pg.get_by_label('수입금액 (연 매출, 공급가액)')).to_have_value('5,000,000'); step('장부 매출 불러오기')
    expect(pg.get_by_label('소득공제 합계')).to_have_value('1,500,000')
    # 과세표준 3,500,000 × 6% = 210,000 + 지방 21,000 = 231,000
    expect(pg.get_by_text('추가 납부 예상')).to_be_visible()
    expect(pg.locator('b', has_text='231,000원').first).to_be_visible(); step('종소세 계산 (231,000원)')
    pg.get_by_label('세액공제 합계').fill('10000')
    expect(pg.locator('b', has_text='220,000원').first).to_be_visible(); step('세액공제 반영 (220,000원)')
    pg.get_by_label('수입금액 (연 매출, 공급가액)').fill('60000000'); pg.get_by_label('필요경비').fill('10000000')
    pg.get_by_label('소득공제 합계').fill('1500000'); pg.get_by_label('세액공제 합계').fill('70000'); pg.get_by_label('원천징수 3.3%').fill('1980000')
    expect(pg.locator('b', has_text='6,539,500원').first).to_be_visible()
    expect(pg.locator('b', has_text='4,559,500원').first).to_be_visible(); step('15% 구간·기납부 차감 (4,559,500원)')
    pg.get_by_role('button', name=f'{today.year}년 장부 값으로 되돌리기').click()
    expect(pg.get_by_label('수입금액 (연 매출, 공급가액)')).to_have_value('5,000,000'); step('장부 값으로 되돌리기')
    vat = pg.locator('section', has=pg.get_by_role('heading', name='부가세 예상'))
    expect(vat.get_by_text('500,000원').first).to_be_visible(); step('부가세 이번 기 (500,000원)')
    vat.get_by_label('예정고지로 이미 낸 금액').fill('200000')
    expect(vat.locator('b', has_text='300,000원')).to_be_visible(); step('예정고지 차감')
    th = pg.locator('section', has=pg.get_by_role('heading', name='월 실수령 계산'))
    th.get_by_label('월 지급총액 (계약 금액)').fill('5000000')
    expect(th.locator('b', has_text='4,835,000원')).to_be_visible(); step('실수령 프리랜서 (4,835,000원)')
    th.get_by_role('tab', name='개인사업자').click()
    th.get_by_label('업체 수수료·기타 공제 (월)').fill('100000')
    th.get_by_label('국민연금·건강보험 (월)').fill('300000'); th.get_by_label('사업 경비 (월)').fill('500000')
    # 소득공제 1,500,000 / 세액공제 70,000 → 52,500,000 × 24% − 5,760,000 = 6,840,000 − 70,000 = 6,770,000 × 1.1 = 7,447,000 / 12 = 620,583
    expect(th.locator('b', has_text='3,479,417원')).to_be_visible(); step('실수령 개인사업자')
    pg.screenshot(path='/tmp/devbiz-s8-tax.png', full_page=True)

    nav('홈'); pg.wait_for_timeout(300)
    half = 1 if today.month <= 6 else 2
    link = pg.get_by_role('link', name=f'{half}기 부가세 예상 500,000원, 세금 계산 열기')
    expect(link).to_be_visible(); step('홈 부가세 예상')
    link.click(); expect(pg.get_by_role('heading', name='세금 추정 계산')).to_be_visible(); step('홈 → 세금 계산 이동')
    pg.set_viewport_size({'width': 706, 'height': 1100}); pg.wait_for_timeout(200)
    pg.screenshot(path='/tmp/devbiz-s8-wide.png', full_page=True)
    print('scrollWidth', pg.evaluate('document.documentElement.scrollWidth'), 'errors', errs)
    b.close()
