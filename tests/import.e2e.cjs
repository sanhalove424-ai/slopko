'use strict';
// Browser test for importing a log on top of work that is already there, and for telling a
// revision from another draft: notes that differ, a one-sentence overlap, the draft's ID, Esc.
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

const LINE = '시선이 푸른 깃발을 훑고, 푸른 깃발을 다시 훑었다.';
const DRAFT = '동문 경비 일지다. 종이 울렸다. ' + LINE + ' 북이 멎었다. 교대가 끝났다.';
const LONG = Array.from({ length: 30 }, (_, i) => '항구에 ' + (i + 1) + '번째 배가 들어왔다.').join(' ');
const OTHER = LINE + ' ' + LONG;                       // another draft that shares only LINE
const FAR = '배가 항구를 떠났다. 갈매기가 울었다. 선원은 돛을 내렸다.';  // shares nothing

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
  const state = (p) => p.evaluate(() => JSON.parse(sessionStorage.getItem('slopko/4')));
  const asked = async (p) => (await p.locator('#modal[open]').count()) ? p.locator('#modalTitle').textContent() : '';
  const toast = (p) => p.locator('#toast').textContent();
  const answer = (p, yes) => p.click('#modal [data-do="' + (yes ? 'yes' : 'no') + '"]');
  const skip = async (p) => { if (await p.locator('[data-do="sceneSkip"]').count()) await p.click('[data-do="sceneSkip"]'); };
  const edit = async (p, text) => { if (!await p.locator('#draft').count()) await p.click('[data-do="edit"]'); await p.fill('#draft', text); };
  // Presses the button and returns the title of the question, or '' when nothing was asked.
  const run = async (p, text) => { await edit(p, text); await p.click('[data-do="check"]'); await p.waitForTimeout(250); const q = await asked(p); if (!q) await skip(p); return q; };
  const load = async (p, text, v) => {
    await edit(p, text);
    await p.setInputFiles('#openLog', { name: 'log.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(v)) });
    await p.waitForTimeout(350);
    const q = await asked(p); if (!q) await skip(p); return q;
  };
  const judge = async (p, action, note) => {
    if (note) { if (!await p.locator('details.memo[open]').count()) await p.click('details.memo summary'); await p.fill('#memo', note); }
    if (action) await p.click('[data-choose="' + action + '"]');
  };
  const log = async (p) => {
    await p.click('.desk-bottom [data-do="export"]');
    const v = JSON.parse(await p.locator('#modal[open] #json').inputValue());
    await p.click('#closeModal');
    return v;
  };
  const brief = (v) => v.entries.map((e) => [e.unplaced ? 'held' : 'here', e.decision, e.note, e.scope, e.reasonTag].join('|'));
  const same = (name, got, want) => check(name, JSON.stringify(got) === JSON.stringify(want), got);
  const copy = (v, f) => { const c = JSON.parse(JSON.stringify(v)); f(c.entries[0], c); return c; };

  const cases = {
    async notes() {
      let p = await open();
      await run(p, DRAFT); await judge(p, 'keep');
      const bare = await log(p), noted = copy(bare, (e) => { e.note = '다른 컴퓨터에서 적은 메모'; });
      await load(p, DRAFT, noted);
      same('1a 지금 메모가 비어 있으면 가져온 메모를 채움', brief(await log(p)), ['here|keep|다른 컴퓨터에서 적은 메모|scene|']);
      check('1b 채웠다고 알림', /1건을 붙였습니다/.test(await toast(p)), await toast(p));
      const full = await log(p);
      await load(p, DRAFT, bare);
      same('1c 메모가 없는 기록이 지금 메모를 지우지 않음', brief(await log(p)), brief(full));

      const clash = copy(bare, (e) => { e.note = '세 번째 메모'; }), both = ['here|keep|다른 컴퓨터에서 적은 메모|scene|', 'held|keep|세 번째 메모|scene|'];
      await load(p, DRAFT, clash);
      same('1d 메모가 서로 다르면 지금 것은 그대로, 가져온 것은 따로', brief(await log(p)), both);
      check('1e 따로 남겼다고 알림', /따로 남겼습니다/.test(await toast(p)), await toast(p));
      for (const v of [clash, noted, clash, await log(p)]) await load(p, DRAFT, v);
      same('1f 같은 파일들을 되풀이해 불러와도 늘지 않음', brief(await log(p)), both);
      check('1g 이미 들어 있다고 알림', /이미 모두 들어 있는/.test(await toast(p)), await toast(p));
      await p.reload(); await p.click('.modes [data-mode="mine"]');
      same('1h 새로고침해도 둘 다 남음', brief(await log(p)), both);
      await run(p, DRAFT + ' 불이 꺼졌다.');
      same('1i 고친 원고를 다시 검사해도 둘 다 남음', brief(await log(p)), both);
      const q = await open();
      await load(q, DRAFT, copy(full, (e, v) => { v.entries.push({ ...e, note: '세 번째 메모', unplaced: 'differs' }); }));
      same('1j 새 탭에서 불러와도 둘 다 남음', brief(await log(q)), both);
    },
    async details() {
      const p = await open();
      await run(p, DRAFT); await judge(p, 'keep', '박자');
      const base = await log(p);
      await load(p, DRAFT, copy(base, (e) => { e.scope = 'character'; e.reasonTag = 'voice'; }));
      same('2a 적용 범위와 이유 태그가 다르면 따로 남김', brief(await log(p)), ['here|keep|박자|scene|', 'held|keep|박자|character|voice']);
      await p.click('.desk-bottom [data-do="history"]');
      const held = await p.locator('#modal [data-unplaced]').first().innerText();
      check('2b 판단 기록에서 무엇이 다른지 보임', /같은 판단/.test(held) && /인물 말버릇/.test(held) && /인물 목소리/.test(held), held);
      await p.click('#closeModal');
      await load(p, DRAFT, copy(base, (e) => { e.scope = 'work'; }));
      same('2c 메모가 같아도 적용 범위가 또 다르면 버리지 않음', brief(await log(p)), ['here|keep|박자|scene|', 'held|keep|박자|character|voice', 'held|keep|박자|work|']);

      const q = await open();
      await run(q, DRAFT); await judge(q, 'keep', '박자');
      const now = await log(q), older = copy(now, (e) => { e.history = [{ action: 'cut', at: '2026-01-01T00:00:00.000Z' }, ...e.history]; });
      for (const n of [1, 2]) await load(q, DRAFT, older);
      let v = await log(q);
      same('2d 앞서 바꾼 이력은 판단에 합침', v.entries.map((e) => e.history.map((h) => h.action).join('>')), ['cut>keep']);
      await load(q, DRAFT, now); v = await log(q);
      same('2e 이력이 짧은 기록을 불러와도 이력이 줄지 않음', v.entries.map((e) => e.history.map((h) => h.action).join('>')), ['cut>keep']);

      const r = await open();
      await run(r, DRAFT); await judge(r, null, '판단 없이 적은 메모');
      const only = await log(r);
      await load(r, DRAFT, only);
      same('2f 메모만 있는 기록을 다시 불러와도 늘지 않음', brief(await log(r)), brief(only));
      await judge(r, 'keep'); await r.click('[data-do="unjudge"]');
      const cleared = await log(r);
      await load(r, DRAFT, cleared);
      same('2g 선택을 취소한 기록을 다시 불러와도 늘지 않음', brief(await log(r)), brief(cleared));
    },
    async drafts() {
      let p = await open();
      await run(p, '왕은 웃었다. ' + LINE); await judge(p, 'cut', '왕의 장면');
      const first = await log(p);
      check('3a 한 문장만 같은 다른 글이면 고친 글인지 물음', /고친 글인가요/.test(await run(p, OTHER)));
      await answer(p, false); await skip(p);
      let s = await state(p);
      check('3b 새로 시작하면 판단도 원고 ID도 이어받지 않음', !s.mine.recs.length && s.mine.id !== first.document.id, s.mine.recs);

      p = await open();
      check('3c 다른 원고의 기록이 한 문장만 맞으면 물음', /이 원고의 기록/.test(await load(p, OTHER, first)));
      await answer(p, false); await skip(p); s = await state(p);
      check('3d 불러오지 않으면 아무것도 붙지 않음', !s.mine.recs.length && !s.pending && s.mine.id !== first.document.id, s.mine.recs);
      await load(p, OTHER, first); await answer(p, true); await skip(p);
      same('3e 그래도 불러오면 붙음', brief(await log(p)), ['here|cut|왕의 장면|scene|']);

      p = await open();
      await run(p, DRAFT); await judge(p, 'keep', '박자');
      const log1 = await log(p);
      same('3f 문장 하나를 고친 글은 묻지 않고 이어 감', await run(p, DRAFT.replace('종이', '북이')), '');
      same('3g 뒤에 길게 이어 쓴 글도 묻지 않고 이어 감', await run(p, DRAFT + ' ' + LONG), '');
      same('3h 이어 간 판단', brief(await log(p)), brief(log1));
      p = await open();
      same('3i 앞뒤 문장이 남아 있으면 고친 원고의 기록도 묻지 않고 붙임', await load(p, DRAFT.replace('종이', '북이') + ' ' + LONG, log1), '');
      same('3j 붙은 판단', brief(await log(p)), brief(log1));

      const old = { format: 'SlopKO/3', version: '0.1.0', document: {}, entries: [{ text: LINE, type: log1.entries[0].type, decision: 'keep', note: '옛 메모' }] };
      p = await open();
      check('3k 앞뒤 문장이 없는 옛 기록 한 건은 물음', Boolean(await load(p, OTHER, old)));
      await answer(p, true); await skip(p);
      same('3l 맞다고 하면 붙음', brief(await log(p)), ['here|keep|옛 메모|scene|']);
    },
    async identity() {
      let p = await open();
      await run(p, DRAFT); await judge(p, 'keep', '박자');
      const file = await log(p);
      const told = async (why) => { const q = await open(); await edit(q, DRAFT); await q.click('[data-do="check"]'); await q.fill('#sceneWhy', why); await q.click('[data-do="sceneOk"]'); return q; };
      p = await told('여기서 적은 답');
      const id = (await state(p)).mine.id;
      await load(p, DRAFT, file);
      let s = await state(p);
      check('4a 인물 답만 있는 원고도 제 ID를 지킴', s.mine.id === id && s.mine.scene.why === '여기서 적은 답', [id, s.mine.id]);
      same('4b 판단은 붙음', brief(await log(p)), brief(file));
      const other = await log(await told('파일에 적은 답'));
      await load(p, DRAFT, other); s = await state(p);
      check('4c 답이 서로 다르면 지금 답을 지키고 그렇게 알림', s.mine.id === id && s.mine.scene.why === '여기서 적은 답' && /지금 답/.test(await toast(p)), await toast(p));
      p = await open();
      await load(p, DRAFT, file);
      same('4d 빈 새 탭에서는 기록의 원고 ID를 이어 감', (await state(p)).mine.id, file.document.id);
      p = await open();
      check('4e 인물 답만 든 기록은 다른 글에 붙이기 전에 물음', /이 원고의 기록/.test(await load(p, FAR, other)));
      await answer(p, false); await skip(p);
      check('4f 불러오지 않으면 답도 ID도 그대로', await state(p).then((x) => !x.mine.scene.why && x.mine.id !== other.document.id));
      p = await open();
      same('4g 같은 글이면 묻지 않고 답을 불러옴', [await load(p, DRAFT, other), (await state(p)).mine.scene.why], ['', '파일에 적은 답']);
    },
    async dismiss() {
      let p = await open();
      await run(p, DRAFT); await judge(p, 'keep', '박자');
      const file = await log(p);
      const ways = { 'Esc': (q) => q.keyboard.press('Escape'), '닫기 단추': (q) => q.click('#closeModal'), '창 바깥': (q) => q.mouse.click(5, 5) };
      for (const [name, close] of Object.entries(ways)) {
        const q = await open();
        check('5a ' + name + ': 다른 원고의 기록이면 물음', Boolean(await load(q, FAR, file)));
        await close(q); await q.waitForTimeout(200); await skip(q);
        const s = await state(q);
        check('5b ' + name + ': 닫으면 불러오지 않은 것으로 끝남', !await asked(q) && !s.pending && !s.mine.recs.length && /불러오지 않았습니다/.test(await toast(q)), await toast(q));
        same('5c ' + name + ': 다시 검사해도 또 묻지 않음', await run(q, FAR + ' 밤이 왔다.'), '');
        same('5d ' + name + ': 맞는 원고에는 다시 불러올 수 있음', [await load(q, DRAFT, file), brief(await log(q)).length], ['', 1]);
      }
      // The first question is answered with a button and the second opens right after it.
      p = await open();
      await run(p, '왕은 웃었다. ' + LINE); await judge(p, 'cut');
      check('5e 고친 글인지 먼저 물음', /고친 글인가요/.test(await load(p, FAR, file)));
      await answer(p, false); await p.waitForTimeout(250);
      check('5f 이어서 기록을 물음', /이 원고의 기록|다른 원고의 기록/.test(await asked(p)));
      await answer(p, true); await skip(p);
      same('5g 두 번 답한 대로 됨', brief(await log(p)), ['held|keep|박자|scene|']);
      // Closing the first question cancels the check only. The log waits and says so.
      p = await open();
      await run(p, '왕은 웃었다. ' + LINE); await judge(p, 'cut');
      await load(p, OTHER, file); await p.keyboard.press('Escape'); await p.waitForTimeout(200);
      check('5h 고친 글인지 묻는 창을 닫으면 편집 화면에 머묾', await p.locator('#draft').inputValue() === OTHER);
      check('5i 기록이 기다리고 있다고 알림', Boolean((await state(p)).pending) && /아직 붙이지 않았습니다/.test(await toast(p)), await toast(p));
    },
  };
  try {
    await Promise.all(Object.entries(cases).map(async ([name, f]) => { try { await f(); } catch (e) { check(name + ' (예외)', false, String(e).split('\n')[0]); } }));
    check('6 페이지 오류 없음', errors.length === 0, errors);
  } finally { await browser.close(); }
  console.log((total - bad) + '/' + total);
  process.exitCode = bad ? 1 : 0;
})();
