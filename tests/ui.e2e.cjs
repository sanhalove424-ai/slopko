'use strict';
// Browser test for the local checker page (checker/index.html opened as a local file).
// Flow: type a synthetic draft -> switch to a sample -> come back to my draft ->
// clear the draft / clear the decisions -> export the decision log -> masked comparison ->
// reason tags, scope and reversals -> decisions carried into an edited draft.
//
// Needs Playwright:  npm install  &&  npx playwright install chromium
// Or use an installed Chrome:  CHROME_PATH=/path/to/chrome node tests/ui.e2e.cjs
const { chromium } = require('playwright');
const Ajv2020 = require('ajv/dist/2020');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const root = path.join(__dirname, '..');
const url = process.env.SLOPKO_URL || pathToFileURL(path.join(root, 'checker', 'index.html')).href;
const draft = fs.readFileSync(path.join(root, 'examples', 'synthetic-ko.txt'), 'utf8');
const validate = new Ajv2020({ allErrors: true, allowUnionTypes: true }).compile(JSON.parse(fs.readFileSync(path.join(root, 'schema', 'decision-log.schema.json'), 'utf8')));
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: !!ok, detail });
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail ? ' — ' + detail : ''));
};

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || undefined,
    args: process.env.CI ? ['--no-sandbox'] : [],
  });
  const context = await browser.newContext({ acceptDownloads: true, locale: 'ko-KR', viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  const external = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('request', (r) => {
    const u = r.url();
    if (!u.startsWith('file:') && !u.startsWith('blob:') && !u.startsWith('data:') && !u.startsWith(new URL(url).origin)) external.push(u);
  });
  const count = () => page.locator('.desk-bottom .count').textContent().catch(() => null);
  const mine = () => page.click('.modes [data-mode="mine"]');
  const sample = () => page.click('.modes [data-mode="sample"]');

  try {
    await page.goto(url);
    await page.waitForSelector('#workspace .desk');

    // 1. Input
    await mine();
    await page.fill('#draft', draft);
    await page.click('[data-do="check"]');
    await page.waitForSelector('.review-header');
    check('1 입력 후 검사', (await page.locator('.review-header b').textContent()).trim() === '1 / 5');
    await page.click('[data-choose="keep"]');
    await page.click('details.memo summary');
    await page.fill('#memo', '합성 메모: 일부러 남긴 대조');
    await page.click('[data-choose="revise"]');
    check('1b 판단 2건과 메모 기록', (await count()) === '판단 2 / 5', await count());

    // 2. Sample switch (decisions on a sample stay separate)
    await sample();
    await page.selectOption('#sample', 'essay');
    await page.waitForSelector('.review-header');
    await page.click('[data-choose="cut"]');
    check('2 샘플 전환과 샘플 판단', (await count()).startsWith('판단 1'), await count());

    // 3. Back to my draft
    await mine();
    await page.waitForSelector('.source-name');
    check('3 내 원고로 돌아오면 원고와 판단 유지', (await count()) === '판단 2 / 5', await count());

    // 3b. Copy a sample over my draft, then restore the previous draft once
    await sample();
    await page.click('[data-do="clone"]');
    await page.click('#modal [data-do="yes"]');
    await page.waitForSelector('#draft');
    await page.click('[data-do="undoInput"]');
    await page.waitForSelector('.source-name');
    check('3b 예문 복사 뒤 이전 원고 복원', (await count()) === '판단 2 / 5', await count());

    // 4. Clear the text: asks first because decisions would go with it
    await page.click('[data-do="edit"]');
    await page.waitForSelector('#draft');
    check('4 버튼 이름이 "원고 지우기"', (await page.locator('[data-do="clear"]').textContent()).trim() === '원고 지우기');
    await page.click('[data-do="clear"]');
    const confirmText = await page.locator('#modal[open] p').first().textContent();
    check('4a 판단이 있으면 확인창에서 함께 지워짐을 알림', /판단 2건/.test(confirmText) && /메모 1건/.test(confirmText), confirmText);
    await page.click('#modal [data-do="no"]');
    check('4b 취소하면 원고 그대로', (await page.inputValue('#draft')).length > 0);
    await page.click('[data-do="clear"]');
    await page.click('#modal [data-do="yes"]');
    check('4c 확인하면 원고가 비워짐', (await page.inputValue('#draft')) === '');
    await page.click('[data-do="undoInput"]');
    await page.waitForSelector('#draft');
    check('4d 이전 원고 복원으로 원고가 돌아옴', (await page.inputValue('#draft')) === draft);
    check('4e 복원 뒤 빈 원고로 되돌리는 "이전 원고 복원" 버튼이 남지 않음', (await page.locator('[data-do="undoInput"]').count()) === 0);
    await page.click('[data-do="check"]');
    await page.waitForSelector('.desk-bottom');
    check('4f 복원한 원고의 판단 유지', (await count()) === '판단 2 / 5', await count());

    // 5. Clear decisions only
    await page.click('[data-do="clearLog"]');
    const logText = await page.locator('#modal[open] p').first().textContent();
    check('5a 판단 기록 지우기 확인창은 원고를 그대로 둔다고 알림', /원고는 그대로/.test(logText), logText);
    await page.click('#modal [data-do="yes"]');
    check('5b 판단 기록만 지워짐', (await count()) === '판단 0 / 5' && (await page.locator('.source-name').count()) === 1, await count());
    check('5c 기록이 없으면 저장 버튼 숨김', (await page.locator('.desk-bottom [data-do="export"]').count()) === 0);

    // 6. Export the decision log
    await page.click('[data-choose="keep"]');
    await page.click('details.memo summary');
    await page.fill('#memo', '합성 메모: 대조 다음 해설');
    await page.click('[data-choose="revise"]');
    await page.click('.desk-bottom [data-do="export"]');
    await page.waitForSelector('#modal[open] [data-do="saveJson"]');
    const warn = await page.locator('#modal p').first().textContent();
    check('6a 내려받기 전에 원문이 파일에 들어간다고 알림', /원문/.test(warn), warn);
    const [download] = await Promise.all([page.waitForEvent('download'), page.click('#modal [data-do="saveJson"]')]);
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'slopko-')), download.suggestedFilename());
    await download.saveAs(file);
    const json = JSON.parse(fs.readFileSync(file, 'utf8'));
    const textsFromDraft = json.records.every((e) => draft.normalize('NFC').includes(e.target.text));
    check('6b JSON 파일 저장', json.format === 'SlopKO/4' && json.engine.version === '0.1.0' && json.records.length === 2 && textsFromDraft && json.records.some((e) => e.note),
      download.suggestedFilename() + ' · 항목 ' + json.records.length + ' · 선택한 원문 포함 ' + textsFromDraft);
    await page.click('#closeModal');

    // 9. Masked comparison (passage 2 is a pair: sentences 4 and 5)
    const full = draft.normalize('NFC').trim();
    const second = '그것은 마을 전체를 지키겠다는 무언의 표현이었다.';
    const first = '그는 단순히 배를 지키는 사람이 아니었다.';
    const masked = async () => (await page.locator('#maskedPane').textContent()).replace(/⋯/g, '');
    const original = async () => (await page.locator('.pane').first().textContent()).replace(/⋯/g, '');
    await page.click('.review-header [data-pick="1"]');
    await page.click('[data-do="compare"]');
    check('9a 둘째 문장을 가린 판이 먼저 열림', (await original()) === full && (await masked()) === full.replace(' ' + second, ''));
    const [left, right] = await page.locator('.pane').evaluateAll((n) => n.map((x) => x.getBoundingClientRect().toJSON()));
    check('9b 원래 판과 가린 판이 나란히 놓임', Math.abs(left.top - right.top) < 1 && left.right < right.left);
    await page.click('.compare-picks >> text=첫째 문장');
    check('9c 첫째 문장으로 바꿔 가리기', (await masked()) === full.replace(first + ' ', ''));
    await page.click('.compare-picks >> text=대목 전체');
    check('9d 대목 전체 가리기', !(await masked()).includes(first) && !(await masked()).includes(second));
    await page.click('.pane .pick >> text=소년의 눈길이');
    check('9e 원래 판에서 누른 문장 가리기', !(await masked()).includes('소년의 눈길이') && (await masked()).includes(second));
    await page.click('#maskedPane');
    await page.keyboard.press('Escape');
    check('9f 본문을 누른 뒤에도 Esc로 닫으면 원고 그대로', (await page.locator('#manuscript').textContent()) === draft.normalize('NFC').trimEnd() && (await page.locator('.mask-compare').count()) === 0);

    // 10. Reason tags, scope, a decision made from the comparison, and a reversal
    const nasty = '"><img src=x onerror=alert(1)>';
    const tags = async (...names) => { for (const n of names) await page.click('[data-tag="' + n + '"]'); };
    if (!(await page.locator('#scope').isVisible())) await page.click('details.memo summary');
    await tags('intended-repetition', 'character-voice');
    await page.selectOption('#scope', 'character');
    await page.fill('#scopeWho', nasty);
    await page.click('[data-do="compare"]');
    await page.click('.compare-verdict [data-choose="cut"]');
    check('10a 비교 화면에서 정하면 다음 표시로 이동', (await page.locator('.mask-compare').count()) === 0 && (await page.locator('.review-header').count()) === 1);
    await page.click('.review-header [data-pick="1"]');
    check('10b 태그와 범위가 남아 있음', (await page.locator('.tag[aria-pressed="true"]').count()) === 2 && (await page.inputValue('#scopeWho')) === nasty);
    await page.click('[data-choose="keep"]');
    await page.click('.desk-bottom [data-do="history"]');
    const logEntry = page.locator('#modal [data-entry="1"]');
    check('10c 판단 기록에 수용/기각과 되돌림 표시', /유지 · 지적 기각/.test(await logEntry.textContent()) && /되돌림/.test(await logEntry.textContent()), await logEntry.locator('b').textContent());
    check('10d 입력한 이름이 HTML로 실행되지 않음', (await page.locator('#modal img').count()) === 0);
    const exported = async () => {
      await page.waitForSelector('#modal[open] #json');
      const data = JSON.parse(await page.inputValue('#json'));
      await page.click('#closeModal');
      return data;
    };
    await page.click('#modal [data-do="export"]');
    const log = await exported();
    const pair = log.records.find((x) => x.basis.type === 'XT');
    check('10e 내보낸 기록이 스키마에 맞음', validate(log), JSON.stringify(validate.errors || '').slice(0, 300));
    check('10f 태그·범위·가려 본 문장·되돌림이 기록됨',
      pair.tags.join() === 'intended-repetition,character-voice' && pair.scope.character === nasty && pair.compared.hidden.join() === '5' && pair.compared.revision === 'r1' &&
      pair.decision.verdict === 'rejected' && pair.reversal.reversed && pair.reversal.last.kind === 'verdict-changed', JSON.stringify(pair.reversal));

    // 11. Decisions follow the draft into its next version
    const before = log.records.filter((x) => x.decision).length;
    await page.click('[data-do="edit"]');
    await page.fill('#draft', '소년이 돌아왔다.\n\n' + draft.replace(second, ''));
    await page.click('[data-do="check"]');
    await page.waitForSelector('.review-header');
    await page.click('.desk-bottom [data-do="export"]');
    const next = await exported();
    const old = next.records.find((x) => x.id === pair.id);
    check('11a 고친 원고에서 남은 대목의 판단 유지', next.revisions.length === 2 && next.document.id === log.document.id && next.records.filter((x) => x.decision && x.revision === 'r2').length === before - 1, next.records.map((x) => x.basis.type + ':' + x.revision).join(' '));
    check('11b 사라진 대목은 앞 판의 기록으로 남음', old.revision === 'r1' && old.history.at(-1).event === 'text-removed' && validate(next), JSON.stringify(validate.errors || '').slice(0, 300));
    const calm = '새벽 안개가 나루터를 덮었다. 뱃사공은 노를 내려놓고 물가를 바라보았다. 강물이 뱃전을 두드렸다.';
    await page.click('[data-do="edit"]');
    await page.fill('#draft', calm);
    await page.click('[data-do="check"]');
    await page.waitForSelector('.zero');
    await page.click('.desk-bottom [data-do="history"]');
    check('11c 표시가 모두 없어져도 앞 판의 기록을 볼 수 있음', (await page.locator('#modal .log-entry.past').count()) >= 2, String(await page.locator('#modal .log-entry.past').count()));
    await page.click('#closeModal');
    await page.click('[data-do="edit"]');
    await page.fill('#draft', fs.readFileSync(path.join(root, 'examples', 'clean-ko.txt'), 'utf8'));
    await page.click('[data-do="check"]');
    await page.waitForSelector('.zero');
    check('11d 다른 원고에는 앞 원고의 기록이 섞이지 않음', (await page.locator('.desk-bottom [data-do="export"]').count()) === 0);

    // 12. A draft without flags, and a narrow screen
    await page.click('[data-do="compare"]');
    await page.click('.pane .pick >> nth=1');
    check('12a 표시가 없는 원고도 문장을 골라 비교', (await page.locator('.compare-verdict').count()) === 0 && !(await masked()).includes('젖은 손으로') && (await masked()).includes('뱃사공이'));
    await page.setViewportSize({ width: 390, height: 844 });
    const [top, below] = await page.locator('.pane').evaluateAll((n) => n.map((x) => x.getBoundingClientRect().toJSON()));
    check('12b 좁은 화면에서는 위아래로 쌓이고 넘치지 않음', top.bottom < below.top && (await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)));
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.click('[data-do="closeCompare"]');

    // 7. Language switch and rules dialog still work
    await page.click('#lang');
    await page.waitForSelector('.desk-head');
    await page.click('.under-studio [data-dialog="rules"]');
    check('7 영어 전환과 규칙 안내', /What gets flagged/.test(await page.locator('#modalTitle').textContent()));
    await page.click('#closeModal');

    // 8. Page hygiene
    const html = await page.content();
    const leaked = ['천라흑조', '판정표', 'E0', '연구 원문', 'Field note'].filter((w) => html.includes(w));
    check('8a 내부 연구·실제 원고 문구 없음', leaked.length === 0, leaked.join(', '));
    check('8b 외부 요청 없음', external.length === 0, external.slice(0, 3).join(', '));
    check('8c 콘솔 오류 없음', errors.length === 0, errors.slice(0, 3).join(' | '));
  } catch (e) {
    check('예외 없이 끝까지 실행', false, String(e).split('\n')[0]);
  } finally {
    await browser.close();
  }
  const failed = results.filter((r) => !r.ok).length;
  console.log('\n' + (results.length - failed) + ' passed, ' + failed + ' failed');
  process.exit(failed ? 1 : 0);
})();
