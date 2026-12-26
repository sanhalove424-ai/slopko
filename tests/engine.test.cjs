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

test('experimental cues also skip later sentences inside one quotation', () => {
  const inside = run('“배를 묶어 둬라. 그는 단순히 배를 지키는 사람이 아니었다.”', 'ko');
  assert.equal(inside.A.sentences.length, 2);
  assert.equal(inside.G.filter((g) => g.type === 'X' || g.type === 'XT').length, 0);
  const outside = run('“배를 묶어 둬라.” 그는 단순히 배를 지키는 사람이 아니었다.', 'ko');
  assert.equal(outside.G.filter((g) => g.type === 'X' || g.type === 'XT').length, 1);
});

test('an unclosed quotation does not run past its paragraph', () => {
  const { G } = run('“배를 묶어 둬라.\n그는 단순히 배를 지키는 사람이 아니었다.', 'ko');
  assert.equal(G.filter((g) => g.type === 'X' || g.type === 'XT').length, 1);
});

test('an ellipsis inside a line is a pause unless a finished predicate comes first', () => {
  const texts = (t) => E.splitSentences(t).map((s) => s.text);
  assert.deepEqual(texts('그게…… 배가 먼저 떠났어.'), ['그게…… 배가 먼저 떠났어.']);
  assert.deepEqual(texts('모르겠다…… 그는 노를 놓았다.'), ['모르겠다……', '그는 노를 놓았다.']);
  assert.deepEqual(texts('He waited... then left.'), ['He waited... then left.']);
});

test('language detection', () => {
  assert.equal(E.detectLang('강물이 뱃전을 두드렸다.'), 'ko');
  assert.equal(E.detectLang('The current knocked against the hull.'), 'en');
  assert.equal(E.detectLang('12345 ...'), null);
});

test('engine reports the release version', () => {
  assert.equal(E.VERSION, '0.1.4');
});
