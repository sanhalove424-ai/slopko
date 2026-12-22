'use strict';
// Browser test for the local checker page (checker/index.html opened as a local file).
// Flow: type a synthetic draft -> switch to a sample -> come back to my draft ->
// clear the draft / clear the decisions -> export the decision log ->
// reload the tab -> revise the draft -> import the log into a new tab.
//
// Needs Playwright:  npm install  &&  npx playwright install chromium
// Or use an installed Chrome:  CHROME_PATH=/path/to/chrome node tests/ui.e2e.cjs
const { chromium } = require('playwright');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const root = path.join(__dirname, '..');
const url = process.env.SLOPKO_URL || pathToFileURL(path.join(root, 'checker', 'index.html')).href;
const draft = fs.readFileSync(path.join(root, 'examples', 'synthetic-ko.txt'), 'utf8');
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: !!ok, detail });
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail ? ' — ' + detail : ''));
};
// Checking my own draft asks about the character first; this flow is about the flags, so it skips that step.
const skipScene = async (p) => {
  await p.waitForTimeout(150);
  const skip = p.locator('[data-do="sceneSkip"]');
  if (await skip.count()) await skip.click();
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
    await skipScene(page);
    await page.waitForSelector('.review-header');
    check('1 입력 후 검사', (await page.locator('.review-header b').textContent()).trim() === '1 / 5');
    // "Keep" stays on the passage so the writer can add a reason; the others move on.
    await page.click('[data-choose="keep"]');
    await page.click('[data-tag="repeat"]');
    check('1a 유지를 고르면 그 자리에 머물며 이유 태그를 받음', (await page.locator('[data-tag="repeat"]').getAttribute('aria-pressed')) === 'true' && (await page.locator('.review-header b').textContent()).trim() === '1 / 5');
    await page.click('[data-do="next"]');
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
    await skipScene(page);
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
    await page.click('[data-tag="voice"]');
    await page.click('[data-do="next"]');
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
    const textsFromDraft = json.entries.every((e) => draft.normalize('NFC').includes(e.text));
    check('6b JSON 파일 저장', json.format === 'SlopKO/4' && json.version === '0.1.2' && json.entries.length === 2 && textsFromDraft && json.entries.some((e) => e.note) && json.entries.some((e) => e.reasonTag === 'voice' && e.scope === 'scene'),
      download.suggestedFilename() + ' · 항목 ' + json.entries.length + ' · 선택한 원문 포함 ' + textsFromDraft);
    await page.click('#closeModal');

    // 6c-6h. Side by side, reload, revision, discarded edits, import (0.1.1)
    await page.click('[data-do="compare"]');
    const panes = await page.locator('.panes .pane-text').allTextContents();
    check('6c 나란히 비교: 가린 판이 원본보다 짧음', panes.length === 2 && panes[1].length < panes[0].length, panes.map((p) => p.length).join(' / '));
    await page.click('[data-do="compare"]');
    const before = await count();
    await page.reload();
    await page.waitForSelector('#workspace .desk');
    await mine();
    await page.waitForSelector('.source-name');
    check('6d 새로고침 뒤에도 원고와 판단 유지', (await count()) === before, before + ' → ' + (await count()));
    await page.click('[data-do="edit"]');
    await page.fill('#draft', draft + '\n\n새로 덧붙인 문단이다.');
    await page.click('[data-do="cancel"]');
    check('6e 고치던 글을 버리기 전에 확인', /버릴까요/.test(await page.locator('#modalTitle').textContent()));
    await page.click('#modal [data-do="no"]');
    await page.click('[data-do="check"]');
    await skipScene(page);
    await page.waitForSelector('.source-name');
    check('6f 고친 원고를 다시 검사해도 판단 유지', (await count()) === before, before + ' → ' + (await count()));

    const old = path.join(path.dirname(file), 'slopko-3.json');
    fs.writeFileSync(old, JSON.stringify({ format: 'SlopKO/3', version: '0.1.0', document: {}, entries: json.entries.map((e) => ({ text: e.text, type: e.type, decision: e.decision, note: e.note, decidedAt: e.decidedAt })) }));
    for (const [name, log] of [['6g 저장한 기록 불러오기 (SlopKO/4)', file], ['6h 0.1.0 기록 불러오기 (SlopKO/3)', old]]) {
      const other = await context.newPage();
      other.on('pageerror', (e) => errors.push(String(e)));
      await other.goto(url);
      await other.click('.modes [data-mode="mine"]');
      await other.fill('#draft', draft);
      await other.setInputFiles('#openLog', log);
      if (await other.locator('#draft').count()) await other.click('[data-do="check"]', { timeout: 3000 }).catch(() => {});
      await skipScene(other);
      await other.waitForSelector('.desk-bottom .count');
      const n = await other.waitForFunction((want) => document.querySelector('.desk-bottom .count')?.textContent === want, before, { timeout: 5000 }).then(() => true, () => false);
      check(name, n, await other.locator('.desk-bottom .count').textContent());
      await other.close();
    }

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
