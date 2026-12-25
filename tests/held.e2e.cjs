'use strict';
// Browser test for decisions that lose their place: turning flags on and off, editing a nearby
// sentence, taking a held decision off the list, importing the same log twice.
// All drafts are synthetic. Needs Playwright (see ui.e2e.cjs).
// SLOPKO_URL=https://… runs the same checks against a served page.
const { chromium } = require('playwright');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const url = process.env.SLOPKO_URL || pathToFileURL(path.join(__dirname, '..', 'checker', 'index.html')).href;
let bad = 0, total = 0;
const check = (name, ok, detail = '') => {
  total++; if (!ok) bad++;
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok || detail === '' ? '' : ' — ' + JSON.stringify(detail)));
};

const PAD = '골목 끝에 가게가 하나 섰다. 주인은 문을 열지 않았고 간판만 흔들렸다.';
const TAIL = ' 바람이 멎고 새가 날았다.';
const OPENING = PAD + ' 병사는 창을 놓았다. 병사는 끈을 놓았다.' + TAIL;            // O, or OE with E on
const REPEAT = PAD + ' 푸른 깃발을 본 것이 아니라 푸른 깃발을 든 손을 보았다.' + TAIL;  // R, or X with N on
const NOT = '겁이 아니라 추위였다.';
const TWICE = '문이 열렸다. ' + NOT + ' 손이 떨렸다.\n\n불이 꺼졌다. ' + NOT + ' 그는 웃었다.\n\n아침에 눈이 왔고 길은 조용했다.';
const near = (x) => '시선이 문턱을 훑고 갔지만 아무도 없었다. 마당에는 불빛이 없었다. 개 짖는 소리도 멀었다. ' + x + ' 주인이 등을 들었다.';
const DENSE = near('우물가에는 두레박이 없었다.'), SPARSE = near('우물가에는 두레박이 엎어져 있었다.');
const LINE = '시선이 푸른 깃발을 훑고, 푸른 깃발을 다시 훑었다.';
const EAST = '동문 경비 일지다. 종이 울렸다. ' + LINE + ' 북이 멎었다. 교대가 끝났다.', WEST = EAST.replace('동문', '서문');
const GUARD = EAST + '\n\n' + WEST;
const SPEECH = EAST + '\n\n' + WEST.replace('서문 경비 일지다.', '“서문 경비 일지.') + '”';

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: process.env.CI ? ['--no-sandbox'] : [] });
  const errors = [];
  const open = async () => {
    const page = await (await browser.newContext({ locale: 'ko-KR', viewport: { width: 1440, height: 1000 } })).newPage();
    page.setDefaultTimeout(8000);
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto(url);
    await page.click('.modes [data-mode="mine"]');
    return page;
  };
  const confirmIfAsked = async (p) => { if (await p.locator('#modal[open] [data-do="yes"]').count()) await p.click('#modal [data-do="yes"]'); };
  const settle = async (p) => {
    await p.waitForTimeout(150);
    await confirmIfAsked(p);
    await p.waitForSelector('[data-do="sceneSkip"],.review-header,.zero');
    if (await p.locator('[data-do="sceneSkip"]').count()) await p.click('[data-do="sceneSkip"]');
  };
  const edit = async (p, text) => { if (!await p.locator('#draft').count()) await p.click('[data-do="edit"]'); await p.fill('#draft', text); };
  const run = async (p, text) => { await edit(p, text); await p.click('[data-do="check"]'); await settle(p); };
  const flags = async (p, ...on) => {
    await p.click('[data-do="rules"]');
    for (const k of ['E', 'N']) await p.setChecked('.rule-picks input[value="' + k + '"]', on.includes(k));
    await p.click('#modal [data-do="yes"]');
  };
  const judge = async (p, i, action, note) => {
    await p.locator('span.frag[data-pick="' + i + '"]').first().click();
    if (note) { if (!await p.locator('details.memo[open]').count()) await p.click('details.memo summary'); await p.fill('#memo', note); }
    await p.click('[data-choose="' + action + '"]');
  };
  const log = async (p) => {
    if (!await p.locator('.desk-bottom [data-do="export"]').count()) return { entries: [], document: {} };
    await p.click('.desk-bottom [data-do="export"]');
    const v = JSON.parse(await p.locator('#modal[open] #json').inputValue());
    await p.click('#closeModal');
    return v;
  };
  // "R keep note" for a decision in place, "(rules) R keep note" for one held aside.
  const brief = (v) => v.entries.map((e) => (e.unplaced ? '(' + e.unplaced + ') ' : e.sentences.join('-') + ' ') + e.type + ' ' + e.decision + ' ' + e.note);
  const same = (name, got, want) => check(name, JSON.stringify(got) === JSON.stringify(want), got);
  const load = async (p, text, v) => {
    await edit(p, text);
    await p.setInputFiles('#openLog', { name: 'log.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(v)) });
    await p.waitForFunction(() => !JSON.parse(sessionStorage.getItem('slopko/4')).pending || document.querySelector('#modal[open] [data-do="yes"]'));
    await confirmIfAsked(p);
    await p.waitForFunction(() => !JSON.parse(sessionStorage.getItem('slopko/4')).pending);
    await settle(p);
  };
  const heldList = async (p) => { await p.click('.desk-bottom [data-do="history"]'); return p.locator('#modal [data-unplaced]'); };

  const cases = {
    async toggles() {
      let p = await open();
      await run(p, OPENING); await judge(p, 0, 'keep', '박자');
      const start = brief(await log(p));
      await flags(p, 'E');
      same('1a 끝 반복을 켜면 달라진 판단을 따로 남김', brief(await log(p)), ['(rules) O keep 박자']);
      check('1b 표시가 달라졌다고 알림', /표시가 달라진 판단 1건/.test(await p.locator('#toast').textContent()));
      await judge(p, 0, 'cut', '끝까지 겹침');
      await flags(p);
      same('1c 다시 끄면 앞의 판단이 제자리로, 켠 동안의 판단은 따로', brief(await log(p)), [...start, '(rules) OE cut 끝까지 겹침']);
      await flags(p, 'E');
      same('1d 다시 켜면 켠 동안의 판단이 제자리로', brief(await log(p)), ['3-4 OE cut 끝까지 겹침', '(rules) O keep 박자']);
      p = await open();
      await run(p, REPEAT); await judge(p, 0, 'keep', '반복');
      const before = brief(await log(p));
      await flags(p, 'N'); await p.reload(); await p.click('.modes [data-mode="mine"]');
      same('1e ‘…가 아니라’를 켜고 새로고침해도 따로 남아 있음', brief(await log(p)), ['(rules) R keep 반복']);
      await flags(p);
      same('1f 다시 끄면 제자리로', brief(await log(p)), before);
      p = await open();
      await run(p, TWICE); await flags(p, 'N'); await judge(p, 1, 'keep', '둘째만');
      const second = brief(await log(p));
      await flags(p); await flags(p, 'N');
      same('1g 같은 구절이 둘이어도 판단한 쪽으로 돌아감', brief(await log(p)), second);
    },
    async nearby() {
      for (const [name, from, to] of [['2a 가까운 문장에서 말이 줄어도', DENSE, SPARSE], ['2b 가까운 문장에서 말이 늘어도', SPARSE, DENSE]]) {
        const p = await open();
        await run(p, from); await judge(p, 0, 'keep', '회수할 시선');
        await run(p, to);
        same(name + ' 손대지 않은 문장의 판단은 그대로', brief(await log(p)), ['1 G keep 회수할 시선']);
      }
    },
    async rules() {
      // The sentence itself now reads as speech: its rules changed, so the decision must not carry over.
      const p = await open();
      await run(p, GUARD); await judge(p, 1, 'keep', '서문만');
      await run(p, SPEECH);
      same('3a 문장의 규칙이 바뀌면 이어 붙이지 않음', brief(await log(p)), ['(rules) G keep 서문만']);
      await run(p, GUARD);
      same('3b 앞뒤가 똑같은 구절이 둘이면 되돌려도 아무 데나 붙이지 않음', brief(await log(p)), ['(rules) G keep 서문만']);
      // With the west paragraph gone, the east line ends up with exactly the neighbours the west line had.
      const east = '동문 일지다. 종이 울렸다. ' + LINE, west = east.replace('동문', '서문'), rest = '아침이 왔고 길은 조용했다. 새가 날았다.';
      const q = await open();
      await run(q, [east, west, rest].join('\n\n')); await judge(q, 1, 'keep', '서문만');
      await run(q, [east, rest].join('\n\n'));
      same('3c 판단한 단락을 지우면 남은 같은 구절에 붙이지 않음', brief(await log(q)), ['(ambiguous) G keep 서문만']);
      await run(q, [east, rest].join('\n\n') + ' 불이 꺼졌다.');
      same('3d 다시 검사해도 마찬가지', brief(await log(q)), ['(ambiguous) G keep 서문만']);
      await run(q, [east, west, rest].join('\n\n'));
      same('3e 지운 단락을 되살리면 제자리로', brief(await log(q)), ['6 G keep 서문만']);
    },
    async drop() {
      const p = await open();
      await run(p, GUARD); await judge(p, 0, 'cut', '동문만'); await judge(p, 1, 'keep', '서문만');
      await run(p, '짧은 머리말이다.\n\n' + EAST.replace('훑고, ', '스치고, ') + '\n\n' + SPEECH.split('\n\n')[1]);
      const all = brief(await log(p));
      check('4a 따로 남은 판단 두 건', all.filter((x) => x[0] === '(').length === 2, all);
      let held = await heldList(p);
      check('4b 항목마다 빼기 단추', await held.locator('[data-drop]').count() === 2);
      const first = await held.nth(0).innerText();
      await held.nth(0).locator('[data-drop]').click();
      check('4c 뺀 항목은 접히고 나머지는 그대로', await p.locator('#modal [data-dropped]').count() === 1 && await held.count() === 1);
      check('4d 초점이 되돌리기에 남음', /^되돌리기/.test(await p.evaluate(() => document.activeElement.getAttribute('aria-label') || '')));
      await p.locator('#modal [data-dropped] [data-drop]').click();
      check('4e 창을 닫기 전에는 되돌림', await held.count() === 2 && await held.nth(0).innerText() === first);
      await held.nth(0).locator('[data-drop]').click();
      await p.click('#closeModal');
      check('4f 닫으면 초점이 판단 기록 단추로', await p.waitForFunction(() => document.activeElement.dataset.do === 'history', null, { timeout: 2000 }).then(() => true, () => false));
      const left = brief(await log(p));
      check('4g 저장 기록에서도 한 건만 빠짐', left.length === all.length - 1 && all.filter((x) => !left.includes(x)).length === 1, left);
      await p.reload(); await p.click('.modes [data-mode="mine"]');
      same('4h 새로고침해도 다시 나타나지 않음', brief(await log(p)), left);
      held = await heldList(p);
      check('4i 목록에도 한 건', await held.count() === 1);
      await held.nth(0).locator('[data-drop]').click();
      await p.click('#closeModal');
      check('4j 모두 빼면 ‘다시 확인할 판단’이 사라짐', (await heldList(p), !/다시 확인할 판단/.test(await p.locator('#modalContent').innerText())));
      await p.click('#closeModal');
    },
    async again() {
      let p = await open();
      await run(p, GUARD); await judge(p, 1, 'keep', '서문만');
      await run(p, SPEECH); await judge(p, 1, 'cut', '다시 판단');
      const file = await log(p), want = brief(file);
      for (const n of [1, 2]) { await load(p, SPEECH, file); same('5a 같은 기록을 ' + n + '번 다시 불러와도 그대로', brief(await log(p)), want); }
      check('5b 이미 들어 있다고 알림', /이미 모두 들어 있는/.test(await p.locator('#toast').textContent()));
      p = await open();
      for (const n of [1, 2]) { await load(p, SPEECH, file); same('5c 새 탭에서 ' + n + '번 불러와도 그대로', brief(await log(p)), want); }
      // A decision held aside because E was on must not switch E back on and push the current one out.
      p = await open();
      await run(p, OPENING); await judge(p, 0, 'keep', '박자');
      await flags(p, 'E'); await judge(p, 0, 'cut', '끝까지 겹침'); await flags(p);
      const both = await log(p), q = await open();
      await load(q, OPENING, both);
      same('5d 따로 남긴 판단 때문에 표시가 저절로 켜지지 않음', brief(await log(q)), brief(both));
      p = await open();
      await run(p, OPENING); await flags(p, 'E'); await judge(p, 0, 'keep', '박자');
      const on = await log(p), r = await open();
      await load(r, OPENING, on);
      same('5e 켠 표시에 남긴 판단은 그 표시를 켜서 붙임', brief(await log(r)), ['3-4 OE keep 박자']);
    },
  };
  try {
    await Promise.all(Object.entries(cases).map(async ([name, f]) => { try { await f(); } catch (e) { check(name + ' (예외)', false, String(e).split('\n')[0]); } }));
    check('6 페이지 오류 없음', errors.length === 0, errors);
  } finally { await browser.close(); }
  console.log((total - bad) + '/' + total);
  process.exitCode = bad ? 1 : 0;
})();
