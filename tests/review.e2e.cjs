'use strict';
// Browser test for losing or leaking work: re-check, unchecked edits, files, reload, hostile text.
// Run like ui.e2e.cjs. SLOPKO_URL points it at another copy of the page.
const { chromium } = require('playwright');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { pathToFileURL } = require('node:url');

const root = path.join(__dirname, '..');
const url = process.env.SLOPKO_URL || pathToFileURL(path.join(root, 'checker', 'index.html')).href;
const draft = fs.readFileSync(path.join(root, 'examples', 'synthetic-ko.txt'), 'utf8');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'slopko-'));
const file = (name, bytes) => { const p = path.join(tmp, name); fs.writeFileSync(p, bytes); return p; };
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => {
  if (ok) passed++; else failed++;
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail === '' ? '' : ' — ' + detail));
};

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || undefined,
    args: process.env.CI ? ['--no-sandbox'] : [],
  });
  const scenario = async (name, body) => {
    const context = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1280, height: 900 } });
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    try {
      await page.goto(url);
      await page.waitForSelector('#workspace .desk');
      await body(page);
    } catch (e) { check(name, false, String(e).split('\n')[0]); }
    await context.close();
  };
  const mine = (page) => page.click('.modes [data-mode="mine"]');
  const start = async (page, text) => {
    await mine(page);
    await page.fill('#draft', text);
    await page.click('[data-do="check"]');
    await page.waitForSelector('.desk-bottom .count');
  };
  const count = (page) => page.locator('.desk-bottom .count').textContent();
  const judge = async (page, n) => { for (let i = 0; i < n; i++) await page.click('[data-choose="keep"]'); };

  await scenario('R1 다시 검사', async (page) => {
    await start(page, draft);
    await page.click('details.memo summary');
    await page.fill('#memo', '합성 메모');
    await judge(page, 3);
    await page.click('[data-do="edit"]');
    await page.fill('#draft', draft.replace('새벽 안개가', '짙은 안개가'));
    await page.click('[data-do="check"]');
    check('R1 다른 문장을 고치고 다시 검사해도 판단이 남음', (await count(page)) === '판단 3 / 5', await count(page));
    await page.click('.desk-bottom [data-do="export"]');
    const entries = JSON.parse(await page.inputValue('#json')).entries;
    check('R1b 메모도 함께 남음', entries.some((e) => e.note === '합성 메모'));
    await page.click('#closeModal');
    await page.click('[data-do="edit"]');
    await page.fill('#draft', draft.replace('단순히 배를', '그저 배를'));
    await page.click('[data-do="check"]');
    check('R1c 문장이 바뀐 대목의 판단은 이어 오지 않고 알림', (await count(page)) === '판단 2 / 5' && /1건/.test(await page.locator('#toast').textContent()), await count(page));
  });

  await scenario('R2 결과로 돌아가기', async (page) => {
    await start(page, draft);
    await page.click('[data-do="edit"]');
    await page.fill('#draft', draft + '\n\n새로 쓴 문단이다.');
    await page.click('[data-do="cancel"]');
    await page.click('[data-do="edit"]');
    await page.click('[data-do="undoInput"]');
    check('R2 검사 결과로 돌아가도 고치던 원고를 되살릴 수 있음', (await page.inputValue('#draft')).includes('새로 쓴 문단이다.'));
  });

  await scenario('R3 같은 파일', async (page) => {
    const same = file('same.txt', draft);
    const load = async () => { await page.setInputFiles('#openTxt', same); await page.waitForFunction(() => document.querySelector('#draft').value.length > 0); };
    await mine(page);
    await load();
    await page.click('[data-do="check"]');
    await judge(page, 1);
    await page.click('[data-do="edit"]');
    await load();
    await page.waitForTimeout(200);
    await page.click('[data-do="check"]');
    check('R3 같은 파일을 다시 열어도 판단이 남음', (await count(page)) === '판단 1 / 5', await count(page));
  });

  await scenario('R4 새로고침', async (page) => {
    let asked = 0;
    page.on('dialog', (d) => { asked++; d.dismiss(); });
    await start(page, draft);
    await page.reload().catch(() => {});
    check('R4a 판단이 없으면 새로고침을 막지 않음', asked === 0);
    await page.waitForSelector('#workspace .desk');
    await start(page, draft);
    await judge(page, 1);
    await page.evaluate(() => setTimeout(() => location.reload()));
    await page.waitForTimeout(500);
    check('R4b 저장하지 않은 판단이 있으면 새로고침 전에 물음', asked === 1, asked);
  });

  await scenario('R5 파일 인코딩', async (page) => {
    await mine(page);
    const cp949 = Buffer.from([0xbe, 0xc8, 0xb0, 0xb3, 0xb0, 0xa1, 0x20, 0xb0, 0xc8, 0xc8, 0xf7, 0xc0, 0xda]);
    await page.setInputFiles('#openTxt', file('cp949.txt', cp949));
    await page.waitForTimeout(200);
    check('R5a CP949 파일', (await page.inputValue('#draft')) === '안개가 걷히자');
    await page.setInputFiles('#openTxt', file('utf16.txt', Buffer.from('\ufeff배가 떠났다.', 'utf16le')));
    await page.waitForTimeout(200);
    check('R5b UTF-16 파일', (await page.inputValue('#draft')) === '배가 떠났다.');
    await page.setInputFiles('#openTxt', file('binary.txt', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0xff, 0xff, 0x00, 0x01])));
    await page.waitForTimeout(200);
    check('R5c 글자가 아닌 파일은 거절하고 원고를 둠', (await page.inputValue('#draft')) === '배가 떠났다.' && await page.locator('#toast').isVisible());
  });

  await scenario('R6 메모', async (page) => {
    await start(page, draft);
    await page.click('details.memo summary');
    await page.fill('#memo', '\n첫 줄을 비운 메모');
    await page.click('.modes [data-mode="sample"]');
    await mine(page);
    check('R6 화면을 오가도 메모가 그대로임', (await page.inputValue('#memo')) === '\n첫 줄을 비운 메모');
  });

  await scenario('R7 키보드', async (page) => {
    await start(page, draft);
    const target = await page.evaluate(() => {
      const f = [...document.querySelectorAll('.frag')].find((x) => x.getAttribute('aria-pressed') === 'false');
      f.focus();
      getSelection().selectAllChildren(document.querySelector('.review h3'));
      return f.dataset.pick;
    });
    await page.keyboard.press('Enter');
    check('R7 다른 글이 선택돼 있어도 Enter로 대목을 고름', (await page.locator('.frag.is-current').first().getAttribute('data-pick')) === target);
  });

  await scenario('R8 HTML이 든 원고', async (page) => {
    const hostile = '<img src=x onerror="window.__x=1"> 그저 <script>window.__x=1</script> 꿈이 아니었다. "><svg onload=window.__x=1> 결론적으로 끝났다.';
    await start(page, hostile);
    await page.click('details.memo summary');
    await page.fill('#memo', '</textarea><img src=x onerror=window.__x=1>');
    await page.click('[data-choose="keep"]');
    await page.click('.desk-bottom [data-do="history"]');
    await page.waitForTimeout(200);
    const r = await page.evaluate(() => ({ ran: window.__x, nodes: document.querySelectorAll('#workspace img,#workspace script,#manuscript svg,#modal img,#modal script').length }));
    check('R8 원고와 메모의 태그는 글자로만 보임', !r.ran && r.nodes === 0, JSON.stringify(r));
  });

  await scenario('R9 CSP', async (page) => {
    let leaked = 0;
    const server = http.createServer((q, res) => { leaked++; res.end(); });
    await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
    const ran = await page.evaluate(async (port) => {
      const s = document.createElement('script'); s.textContent = 'window.__inline=1'; document.body.append(s);
      new Image().src = 'http://127.0.0.1:' + port + '/?draft=x';
      await new Promise((ok) => setTimeout(ok, 300));
      return window.__inline || 0;
    }, server.address().port);
    server.close();
    check('R9 끼어든 인라인 스크립트와 외부 이미지 요청을 브라우저가 막음', !ran && leaked === 0, 'inline ' + ran + ', 요청 ' + leaked);
  });

  await browser.close();
  console.log('\n' + passed + ' passed, ' + failed + ' failed');
  process.exit(failed ? 1 : 0);
})();
