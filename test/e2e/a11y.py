# 접근성 자동 검사 (axe-core, WCAG 2.1 AA 규칙): 주요 화면 × 폰·PC 너비
import os, json, sys
from playwright.sync_api import sync_playwright
B = os.environ.get('BASE_URL', 'http://localhost:4173')
AXE = open(os.path.join(os.path.dirname(__file__), '..', '..', 'node_modules', 'axe-core', 'axe.min.js')).read()
PAGES = ['/', '/schedule', '/clients', '/clients/new', '/ledger', '/ledger/import', '/more', '/more/mail', '/more/tax', '/more/settings']
total = 0
with sync_playwright() as p:
    b = p.chromium.launch()
    for w, h in [(390, 844), (1280, 800)]:
        pg = b.new_page(viewport={'width': w, 'height': h})
        for path in PAGES:
            pg.goto(B + path); pg.wait_for_timeout(700)
            pg.add_script_tag(content=AXE)
            res = pg.evaluate("""async () => (await axe.run(document, {runOnly: {type: 'tag', values: ['wcag2a','wcag2aa','wcag21a','wcag21aa']}})).violations
              .map(v => ({id: v.id, impact: v.impact, n: v.nodes.length, target: v.nodes.slice(0,2).map(n => n.target.join(' ')), msg: v.help}))""")
            for v in res:
                total += 1
                print(f"{w} {path} [{v['impact']}] {v['id']} x{v['n']} — {v['msg']} :: {v['target']}")
    b.close()
print('violations:', total)
sys.exit(1 if total else 0)
