'use strict';
// Engine tests. Run: node --test tests/engine.test.cjs  (Node 18+; no dependencies)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const E = require('../checker/engine.js');

const read = (name) => fs.readFileSync(path.join(__dirname, '..', 'examples', name), 'utf8').normalize('NFC');
const run = (text, lang) => {
  const A = E.analyze(text, lang || E.detectLang(text));
  return { A, G: E.buildGroups(A) };
};

test('synthetic-ko.txt: expected rule groups in order', () => {
  const { A, G } = run(read('synthetic-ko.txt'));
  assert.equal(A.lang, 'ko');
  assert.equal(A.stats.sentences, 10);
  assert.deepEqual(G.map((g) => g.type), ['P', 'XT', 'V', 'G', 'O']);
  assert.deepEqual(G.map((g) => [g.from + 1, g.to + 1]), [[3, 3], [4, 5], [6, 6], [7, 7], [8, 9]]);
});

test('synthetic-en.txt: expected rule groups in order', () => {
  const { A, G } = run(read('synthetic-en.txt'));
  assert.equal(A.lang, 'en');
  assert.deepEqual(G.map((g) => g.type), ['P', 'XT']);
});

test('clean-ko.txt: nothing flagged', () => {
  const { A, G } = run(read('clean-ko.txt'));
  assert.equal(G.length, 0);
  assert.equal(A.candidates.length, 0);
});

test('every mark points at the text it reports', () => {
  for (const name of ['synthetic-ko.txt', 'synthetic-en.txt']) {
    const text = read(name);
    const { A } = run(text);
    for (const s of A.sentences) {
      assert.equal(text.slice(s.start, s.end), s.text);
      for (const m of s.marks) {
        assert.ok(m.start >= s.start && m.end <= s.end && m.start < m.end, name + ' mark inside sentence');
      }
    }
  }
});

test('same input gives the same result', () => {
  const text = read('synthetic-ko.txt');
  const a = JSON.stringify(run(text).G.map((g) => [g.type, g.from, g.to, g.reasons.map((r) => r.k)]));
  const b = JSON.stringify(run(text).G.map((g) => [g.type, g.from, g.to, g.reasons.map((r) => r.k)]));
  assert.equal(a, b);
});

test('sentence splitter keeps English abbreviations and decimals together', () => {
  const S = E.splitSentences('Dr. Kim paid 3.5 coins. He left.');
  assert.deepEqual(S.map((s) => s.text), ['Dr. Kim paid 3.5 coins.', 'He left.']);
});

test('experimental cues skip sentences that open with dialogue marks', () => {
  const { G } = run('“그는 단순히 배를 지키는 사람이 아니었다.”', 'ko');
  assert.equal(G.filter((g) => g.type === 'X' || g.type === 'XT').length, 0);
});

test('language detection', () => {
  assert.equal(E.detectLang('강물이 뱃전을 두드렸다.'), 'ko');
  assert.equal(E.detectLang('The current knocked against the hull.'), 'en');
  assert.equal(E.detectLang('12345 ...'), null);
});

test('engine reports the release version', () => {
  assert.equal(E.VERSION, '0.1.0');
});

// --- audit 2026-12-22: cases v0.1.0 got wrong or did not cover ---
const types = (text, lang) => run(text, lang || 'ko').G.map((g) => g.type);
const hits = (text, rule, lang) => run(text, lang || 'ko').A.sentences.flatMap((s) => s.reasons.filter((r) => r.rule === rule).map((r) => r.t));
const split = (text) => E.splitSentences(text).map((s) => s.text);

test('E: polite endings alone are not a repeated ending', () => {
  assert.deepEqual(types('저는 문을 열었습니다. 바람이 불었습니다. 등불이 꺼졌습니다.'), []);
  assert.deepEqual(types('이 칼은 가볍습니다. 저 활은 무겁습니다. 그는 학생입니다. 저이는 무인입니다.'), []);
});

test('E: a repeated stem is still flagged, polite or plain', () => {
  assert.deepEqual(hits('불이 켜져 있었습니다. 문이 열려 있었습니다.', 'E'), ['있었습니다', '있었습니다']);
  assert.deepEqual(hits('그는 웃고 있었다. 아이는 자고 있었다.', 'E'), ['있었다', '있었다']);
});

test('X: silk and "the day before yesterday" are not contrasts', () => {
  assert.deepEqual(hits('비단옷을 입은 사내는 상인이 아니었다.', 'X'), []);
  assert.deepEqual(hits('비단 장막 뒤의 그림자는 사람이 아니었다.', 'X'), []);
  assert.deepEqual(hits('그저께 찾아온 손님은 형이 아니었다.', 'X'), []);
  assert.equal(hits('비단 그만의 문제가 아니었다.', 'X').length, 1);
  assert.equal(hits('그것은 그저 꿈이 아니었다.', 'X').length, 1);
});

test('T: common conjugations are found, a plain subject is not', () => {
  for (const text of ['문이 열려 있다는 사실을 알게 됐다.', '늦었다는 사실을 알게 된 뒤였다.', '혼자라는 사실을 깨닫고 멈췄다.', '그것은 분명한 신호다.', '그것은 무언의 표현이다.']) {
    assert.equal(hits(text, 'T').length, 1, text);
  }
  assert.deepEqual(hits('문에는 강력한 상징이 새겨져 있었다.', 'T'), []);
  assert.deepEqual(hits('이럴 때는 분명한 표현이 필요했다.', 'T'), []);
});

test('V: adverbs and "could not" are not a list of absences', () => {
  for (const text of ['그래도 말 한마디도 없었다.', '속도 제한도 없었다.', '말을 할 수도 없고 안 할 수도 없었다.', '밤에도 기척도 없었다.']) {
    assert.deepEqual(hits(text, 'V'), [], text);
  }
  assert.equal(hits('바람도, 물새 울음소리도 없었다.', 'V').length, 1);
  assert.equal(hits('칼도 방패도 없다.', 'V').length, 1);
});

test('G: wind and arrows do not glance', () => {
  assert.deepEqual(hits('찬바람이 얼굴을 스쳐 지나갔다.', 'G'), []);
  assert.equal(hits('노인의 시선이 얼굴을 스쳐 지나갔다.', 'G').length, 1);
  assert.equal(hits('시선이 방 안을 훑던 참이었다.', 'G').length, 1);
});

test('D: "뿐만 아니라" adds, it does not negate', () => {
  assert.deepEqual(hits('검뿐만 아니라 활도 썼다. 말뿐만 아니라 배도 탔다. 밤뿐만 아니라 낮에도 걸었다.', 'D'), []);
});

test('experimental cues stay out of every sentence of a long quote', () => {
  assert.deepEqual(hits('“나는 떠난다. 그것은 단순한 여행이 아니었다.” 노인이 말했다.', 'X'), []);
  assert.deepEqual(hits('"나는 떠난다. 그것은 단순한 여행이 아니었다." 노인이 말했다.', 'X'), []);
  assert.equal(hits('“나는 떠난다.” 그것은 단순한 여행이 아니었다.', 'X').length, 1);
  // an unbalanced quote must not silence the rest of the draft
  assert.equal(hits('“나는 떠난다.\n그것은 단순한 여행이 아니었다.', 'X').length, 1);
});

test('splitter: a pause is not the end of a sentence', () => {
  assert.deepEqual(split('나는… 나는 몰랐다.'), ['나는… 나는 몰랐다.']);
  assert.deepEqual(split('He... he left.'), ['He... he left.']);
  assert.deepEqual(split('그는 떠났다… 밤이 왔다.'), ['그는 떠났다…', '밤이 왔다.']);
});

test('splitter: "No." ends a sentence unless a number follows', () => {
  assert.deepEqual(split('He said no. She left.'), ['He said no.', 'She left.']);
  assert.deepEqual(split('Take No. 5 now.'), ['Take No. 5 now.']);
});

test('odd input: empty, blank, punctuation only, lone surrogates', () => {
  for (const text of ['', ' \n\t ', '…!?', '\ud800 \u202e글.', '* * *']) {
    const { A, G } = run(text, 'ko');
    assert.equal(G.length, 0);
    for (const s of A.sentences) assert.equal(text.slice(s.start, s.end), s.text);
  }
});

test('a 50,000-character draft is analysed quickly, whatever its shape', () => {
  for (const unit of [read('synthetic-ko.txt') + '\n', '바람도, ', '그저 ', '가', '을' + ' '.repeat(200), '시선 ']) {
    const text = unit.repeat(Math.ceil(50000 / unit.length)).slice(0, 50000);
    const t = process.hrtime.bigint();
    run(text, 'ko');
    const ms = Number(process.hrtime.bigint() - t) / 1e6;
    assert.ok(ms < 2000, JSON.stringify(unit.slice(0, 8)) + ' took ' + ms.toFixed(0) + ' ms');
  }
});
