"""Run with Python + Playwright Chromium. All drafts are synthetic. No server."""
import hashlib
import json
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
URL = (ROOT / 'checker' / 'index.html').as_uri()
LINE = '시선이 푸른 깃발을 훑고, 푸른 깃발을 다시 훑었다.'
EAST = '동문 경비 일지다. 종이 울렸다. ' + LINE + ' 북이 멎었다. 교대가 끝났다.'
WEST = EAST.replace('동문', '서문')
DRAFT = EAST + '\n\n' + WEST
SWAP = WEST + '\n\n' + EAST
SPEECH = EAST + '\n\n' + WEST.replace('서문 경비 일지다.', '“서문 경비 일지.') + '”'
TIE = DRAFT.replace('서문', '정문').replace('동문', '정문')
NOTE = '서문에서만 시선 동작을 유지'
MINE = '.modes [data-mode="mine"]'
KEEP = '[data-choose="keep"]'
errors, external = [], []


def digest(text):
    return hashlib.sha256(text.encode()).hexdigest()


def emit(case, **data):
    print(json.dumps(dict(case=case, **data), ensure_ascii=False), flush=True)


def observe(page):
    page.set_default_timeout(8000)
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    page.on('request', lambda r: external.append(r.url.split(':')[0])
            if not r.url.startswith(('file:', 'blob:', 'data:')) else None)


def storage(page):
    return page.evaluate("JSON.parse(sessionStorage.getItem('slopko/4')).mine")


def export_log(page):
    page.click('.desk-bottom [data-do="export"]')
    data = json.loads(page.locator('#modal[open] #json').input_value())
    page.click('#closeModal')
    return data


def review(page, text, saved=None):
    page.fill('#draft', text)
    if saved:
        page.set_input_files('#openLog', dict(name='synthetic.json', mimeType='application/json',
                                              buffer=json.dumps(saved).encode()))
        page.wait_for_function("""() => !JSON.parse(sessionStorage.getItem('slopko/4')).pending
          || !!document.querySelector('#modal[open] [data-do="yes"]')""")
        if page.locator('#modal[open]').count():
            page.click('#modal [data-do="yes"]')
        page.wait_for_function("() => !JSON.parse(sessionStorage.getItem('slopko/4')).pending")
    else:
        page.click('[data-do="check"]')
    page.wait_for_selector('[data-do="sceneSkip"],.review-header')
    if page.locator('[data-do="sceneSkip"]').count():
        page.click('[data-do="sceneSkip"]')
    page.wait_for_selector('.review-header')
    assert storage(page)['raw'] == text


def inspect(page, text, prev, selected, reason=None):
    """Cross-check both passages, the review log and the export, not just counts."""
    rows = page.locator('span.frag').evaluate_all(
        "els=>els.map(e=>[e.textContent,e.classList.contains('judged')])")
    assert rows == [[LINE, i == selected] for i in range(2)], rows
    ui = []
    for i in range(2):
        page.click(f'.dot-pick[data-pick="{i}"]')
        label = page.locator('.review-content h3').inner_text()
        assert label == ('문장 안의 구절 반복' if text == SPEECH and i == 1 else '시선이 훑는 동작')
        keep = page.locator(KEEP).get_attribute('aria-pressed') == 'true'
        note = page.locator('#memo').input_value()
        assert keep == (i == selected) and note == (NOTE if i == selected else '')
        ui.append([label, keep, note])
    log = export_log(page)
    assert log['document']['textHash'] == digest(text)
    assert log['document']['decisions'] == int(selected is not None)
    assert len(log['entries']) == 1
    row = log['entries'][0]
    for k in ('passageId', 'note', 'type', 'decision', 'decidedAt', 'history', 'reasons', 'textHash'):
        assert row[k] == prev[k], (k, row[k], prev[k])
    assert row.get('unplaced') == reason, row
    if reason:
        assert row['from'] is row['to'] is row['sentences'] is None
        page.click('.desk-bottom [data-do="history"]')
        held = page.locator(f'#modal [data-unplaced="{reason}"]').inner_text()
        assert NOTE in held and '유지' in held
        assert ('검출 규칙' if reason == 'rules' else '원래 위치') in held
        page.click('#closeModal')
    else:
        pos = text.index(LINE) if selected == 0 else text.rindex(LINE)
        assert [row['from'], row['to']] == [pos, pos + len(LINE)]
        assert row['sentences'] == [3 + 5*selected]
        assert row['samePassages']['index'] == selected
    return log, ui


def new_page(ctx):
    p = ctx.new_page()
    p.goto(URL)
    p.click(MINE)
    return p


def run(ctx):
    p = new_page(ctx)
    review(p, DRAFT)
    assert storage(p)['recs'] == []
    p.click('.dot-pick[data-pick="1"]')
    p.click('details.memo summary')
    p.fill('#memo', NOTE)
    p.click(KEEP)
    saved = export_log(p)
    prev = saved['entries'][0]
    assert (prev['type'], prev['decision'], prev['sentences']) == ('G', 'keep', [8])
    assert {r['rule'] for r in prev['reasons']} == {'G', 'R'}
    assert len(prev['history']) == 1
    emit('source', passageId=prev['passageId'], version=saved['version'], sha256=digest(DRAFT))
    held_log = None
    for label, text, selected, reason in [('swap', SWAP, 0, None), ('speech', SPEECH, None, 'rules'),
                                          ('tie', TIE, None, 'ambiguous')]:
        with p.expect_popup() as popup:
            p.evaluate('()=>{window.open(location.href,"_blank")}')
        tab = popup.value
        tab.click(MINE)
        assert storage(tab) == storage(p)
        tab.click('[data-do="edit"]')
        review(tab, text)
        log, ui = inspect(tab, text, prev, selected, reason)
        assert log['document']['previousTextHash'] == digest(DRAFT)
        if label == 'speech':
            held_log = log
        tab.reload()
        tab.click(MINE)
        again, after = inspect(tab, text, prev, selected, reason)
        assert log['entries'] == again['entries'] and ui == after
        row = log['entries'][0]
        emit(label, result='PASS', passageId=row['passageId'], ui=ui, unplaced=reason,
             span=[row['from'], row['to']], reload=True, sha256=digest(text))
        tab.close()
    # Old exports have the original type and reasons but no paragraph data.
    if len(sys.argv) > 1:
        saved = json.loads(Path(sys.argv[1]).read_text(encoding='utf-8'))
        assert saved['document']['textHash'] == digest(DRAFT)
        prev = saved['entries'][0]
    for case, text, payload, origin, selected, why in [
        ('import-exact', DRAFT, saved, prev, 1, None),
        ('import-swapped', SWAP, saved, prev, None, 'ambiguous'),
        ('import-held', SPEECH, held_log, held_log['entries'][0], None, 'rules')
    ]:
        tab = new_page(ctx)
        review(tab, text, payload)
        log, ui = inspect(tab, text, origin, selected, why)
        emit(case, result='PASS', passageId=origin['passageId'], ui=ui, unplaced=why)
        tab.close()


if __name__ == '__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True)
        ctx = browser.new_context(locale='ko-KR', offline=True, service_workers='block',
                                  viewport=dict(width=1440, height=1024))
        ctx.on('page', observe)
        emit('build', browser=browser.version,
             studio=hashlib.sha256((ROOT/'checker'/'studio.js').read_bytes()).hexdigest())
        try:
            run(ctx)
            assert not errors and not external, (errors, external)
            emit('summary', passed=6, failed=0, pageErrors=errors, externalRequests=external)
        finally:
            ctx.close()
            browser.close()
