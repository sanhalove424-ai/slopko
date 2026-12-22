'use strict';
// Decision record tests. Run: node --test tests/records.test.cjs  (Node 18+; no dependencies)
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const E = require('../checker/engine.js');
const R = require('../checker/records.js');

const KO = fs.readFileSync(path.join(__dirname, '..', 'examples', 'synthetic-ko.txt'), 'utf8').normalize('NFC');
const at = (n) => new Date(Date.UTC(2026, 0, 1, 0, n)).toISOString();
const check = (text, revision = 'r1') => {
  const A = E.analyze(text, 'ko');
  return { A, text, records: R.open(text, E.buildGroups(A), revision) };
};
const byType = (list, type) => list.find((r) => r.basis.type === type);

test('sha256 matches the reference implementation, including block edges and Korean', () => {
  for (const s of ['', 'abc', '한국어 소설', '🌊', 'a'.repeat(55), 'a'.repeat(56), 'a'.repeat(63), 'a'.repeat(64), KO.repeat(200)]) {
    assert.equal(R.sha256(s), 'sha256:' + crypto.createHash('sha256').update(s, 'utf8').digest('hex'));
  }
});

test('a new record holds passage, grounds and defaults, with nothing decided', () => {
  const { records } = check(KO);
  assert.equal(records.length, 5);
  const rec = byType(records, 'XT');
  assert.equal(KO.slice(rec.target.start, rec.target.end), rec.target.text);
  assert.equal(rec.target.hash, R.sha256(rec.target.text));
  assert.deepEqual(rec.target.sentences, [4, 5]);
  assert.deepEqual(rec.basis.reasons.map((r) => r.rule), ['X', 'T']);
  assert.deepEqual(rec.scope, { level: 'scene', character: null });
  assert.equal(rec.decision, null);
  assert.equal(rec.reversal.reversed, false);
  assert.ok(records.every((r) => !R.touched(r)));
});

test('ids survive a move and tell identical passages apart', () => {
  const before = byType(check(KO).records, 'V');
  const after = byType(check('소년이 돌아왔다.\n\n' + KO).records, 'V');
  assert.equal(after.id, before.id);
  assert.notEqual(after.target.start, before.target.start);
  const line = '바람도, 물새 울음소리도 없었다.';
  const twins = check(line + '\n\n소년은 노를 쥐었다.\n\n' + line).records.filter((r) => r.basis.type === 'V');
  assert.equal(twins.length, 2);
  assert.equal(twins[0].target.hash, twins[1].target.hash);
  assert.notEqual(twins[0].id, twins[1].id);
});

test('buttons map to accepting or rejecting the flag', () => {
  for (const [action, verdict] of [['keep', 'rejected'], ['revise', 'accepted'], ['cut', 'accepted'], ['defer', 'deferred']]) {
    const [rec] = check(KO).records;
    R.decide(rec, action, at(1), 'r1');
    assert.deepEqual(rec.decision, { verdict, action, at: at(1) });
  }
  assert.throws(() => R.decide(check(KO).records[0], 'delete', at(1), 'r1'), RangeError);
});

test('reversal: accepting then rejecting counts; changing how to fix does not', () => {
  const [rec] = check(KO).records;
  R.decide(rec, 'revise', at(1), 'r1');
  R.decide(rec, 'cut', at(2), 'r1');
  assert.equal(rec.reversal.reversed, false);
  R.decide(rec, 'keep', at(3), 'r1');
  assert.deepEqual(rec.reversal, { reversed: true, count: 1, last: { kind: 'verdict-changed', from: 'accepted', to: 'rejected', at: at(3), revision: 'r1' } });
  assert.equal(rec.history.length, 3);
});

test('reversal: a deferral alone is not one, but does not hide one either', () => {
  const [rec] = check(KO).records;
  R.decide(rec, 'keep', at(1), 'r1');
  R.decide(rec, 'defer', at(2), 'r1');
  assert.equal(rec.reversal.count, 0);
  R.decide(rec, 'cut', at(3), 'r1');
  assert.equal(rec.reversal.count, 1);
});

test('reversal: withdrawing counts until a decision replaces it, and never twice', () => {
  const [rec] = check(KO).records;
  R.decide(rec, 'keep', at(1), 'r1');
  R.withdraw(rec, at(2), 'r1');
  assert.equal(rec.decision, null);
  assert.equal(rec.reversal.last.kind, 'withdrawn');
  const same = structuredClone(rec);
  R.decide(same, 'keep', at(3), 'r1');
  assert.equal(same.reversal.count, 0);
  R.decide(rec, 'cut', at(3), 'r1');
  assert.equal(rec.reversal.count, 1);
  assert.equal(rec.reversal.last.kind, 'verdict-changed');
});

test('undo restores decision and history but leaves the note alone', () => {
  const [rec] = check(KO).records;
  R.decide(rec, 'keep', at(1), 'r1');
  const before = R.snapshot(rec);
  R.decide(rec, 'cut', at(2), 'r1');
  rec.note = '합성 메모';
  Object.assign(rec, before);
  assert.equal(rec.decision.action, 'keep');
  assert.equal(rec.history.length, 1);
  assert.equal(rec.reversal.reversed, false);
  assert.equal(rec.note, '합성 메모');
});

test('tags toggle in a fixed order; a name is kept only for the character scope', () => {
  const [rec] = check(KO).records;
  R.toggleTag(rec, 'just-good');
  R.toggleTag(rec, 'pace');
  assert.deepEqual(rec.tags, ['pace', 'just-good']);
  R.toggleTag(rec, 'pace');
  assert.deepEqual(rec.tags, ['just-good']);
  assert.throws(() => R.toggleTag(rec, 'nope'), RangeError);
  R.setScope(rec, 'character', '  뱃사공 ');
  assert.deepEqual(rec.scope, { level: 'character', character: '뱃사공' });
  R.setScope(rec, 'work', '뱃사공');
  assert.deepEqual(rec.scope, { level: 'work', character: null });
});

test('next revision: untouched passages keep their decision and point at the new text', () => {
  const one = check(KO);
  const rec = byType(one.records, 'V');
  R.decide(rec, 'keep', at(1), 'r1');
  const two = check('소년이 돌아왔다.\n\n' + KO, 'r2');
  const { records, past } = R.carry(one.records, [], two.records, two.text, at(2), 'r2');
  const moved = byType(records, 'V');
  assert.equal(moved.decision.action, 'keep');
  assert.equal(moved.revision, 'r2');
  assert.equal(moved.history[0].revision, 'r1');
  assert.equal(two.text.slice(moved.target.start, moved.target.end), moved.target.text);
  assert.equal(past.length, 0);
  // The older revision can be restored, so it must not change with the new one.
  R.decide(moved, 'cut', at(3), 'r2');
  assert.equal(rec.decision.action, 'keep');
  assert.equal(rec.history.length, 1);
});

test('next revision: a fixed passage moves to the past, and its return is a reversal', () => {
  const gone = '바람도, 물새 울음소리도 없었다. ';
  assert.ok(KO.includes(gone));
  const one = check(KO);
  R.decide(byType(one.records, 'V'), 'cut', at(1), 'r1');
  const two = check(KO.replace(gone, ''), 'r2');
  const second = R.carry(one.records, [], two.records, two.text, at(2), 'r2');
  assert.equal(second.past.length, 1);
  assert.equal(second.past[0].history.at(-1).event, 'text-removed');
  assert.equal(second.past[0].reversal.reversed, false);
  const three = check(KO, 'r3');
  const third = R.carry(second.records, second.past, three.records, three.text, at(3), 'r3');
  const back = byType(third.records, 'V');
  assert.equal(third.past.length, 0);
  assert.equal(back.decision, null, 'needs a fresh decision');
  assert.equal(back.reversal.last.kind, 'text-returned');
});

test('next revision: a kept passage that leaves and returns is not a reversal', () => {
  const gone = '바람도, 물새 울음소리도 없었다. ';
  const one = check(KO);
  R.decide(byType(one.records, 'V'), 'keep', at(1), 'r1');
  const two = check(KO.replace(gone, ''), 'r2');
  const second = R.carry(one.records, [], two.records, two.text, at(2), 'r2');
  const three = check(KO, 'r3');
  const back = byType(R.carry(second.records, second.past, three.records, three.text, at(3), 'r3').records, 'V');
  assert.equal(back.decision.action, 'keep');
  assert.equal(back.reversal.reversed, false);
});

test('a different manuscript is not treated as the next revision', () => {
  const S = (t) => E.analyze(t, 'ko').sentences;
  const other = fs.readFileSync(path.join(__dirname, '..', 'examples', 'clean-ko.txt'), 'utf8');
  assert.equal(R.sameDraft(S(KO), S(KO + '\n\n강이 다시 잠잠해졌다.')), true);
  assert.equal(R.sameDraft(S(KO), S(other)), false);
  assert.equal(R.sameDraft([], S(KO)), false);
});

test('export holds touched records only and is detached from the live ones', () => {
  const { A, text, records } = check(KO);
  R.decide(records[0], 'keep', at(1), 'r1');
  records[1].compared = { hidden: [5], at: at(1), revision: 'r1' };
  const log = R.exportLog({ documentId: 'd', kind: 'mine', engineVersion: E.VERSION, revisions: [R.revision(1, text, A, 5, at(0))], records, past: [], at: at(2) });
  assert.equal(log.format, 'SlopKO/4');
  assert.deepEqual(log.records.map((r) => r.id), [records[0].id]);
  log.records[0].note = 'changed';
  assert.equal(records[0].note, '');
});
