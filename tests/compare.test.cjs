'use strict';
// Masked comparison tests. Run: node --test tests/compare.test.cjs  (Node 18+; no dependencies)
const test = require('node:test');
const assert = require('node:assert/strict');
const { splitSentences } = require('../checker/engine.js');
const C = require('../checker/compare.js');

const show = (text, range, hide) => {
  const S = splitSentences(text).map((s, i) => ({ ...s, i }));
  return C.pieces(text, S, range || { from: 0, to: S.length - 1 }, hide).map((p) => p.gap + p.row.text).join('');
};
const TEXT = '하나다. 둘이다. 셋이다.\n\n넷이다. 다섯이다.';

test('without a hidden sentence the text comes out unchanged', () => {
  assert.equal(show(TEXT), TEXT);
});
test('hiding the second sentence leaves everything else in place', () => {
  assert.equal(show(TEXT, null, { from: 1, to: 1 }), '하나다. 셋이다.\n\n넷이다. 다섯이다.');
});
test('hiding the end or start of a paragraph keeps the paragraph break', () => {
  assert.equal(show(TEXT, null, { from: 2, to: 2 }), '하나다. 둘이다.\n\n넷이다. 다섯이다.');
  assert.equal(show(TEXT, null, { from: 3, to: 3 }), '하나다. 둘이다. 셋이다.\n\n다섯이다.');
});
test('hiding the first, the last or every sentence', () => {
  assert.equal(show(TEXT, null, { from: 0, to: 0 }), '둘이다. 셋이다.\n\n넷이다. 다섯이다.');
  assert.equal(show(TEXT, null, { from: 4, to: 4 }), '하나다. 둘이다. 셋이다.\n\n넷이다.');
  assert.equal(show(TEXT, null, { from: 0, to: 4 }), '');
});
test('context stops at the edges of the draft', () => {
  assert.deepEqual(C.around(5, 1, 1, 6), { from: 0, to: 4 });
  assert.deepEqual(C.around(100, 40, 41, 6), { from: 34, to: 47 });
  assert.equal(show(TEXT, { from: 1, to: 3 }, { from: 2, to: 2 }), '둘이다.\n\n넷이다.');
});
