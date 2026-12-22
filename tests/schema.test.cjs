'use strict';
// The exported log against schema/decision-log.schema.json.
// Run: npm install && node --test tests/schema.test.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Ajv2020 = require('ajv/dist/2020');
const E = require('../checker/engine.js');
const R = require('../checker/records.js');

const root = path.join(__dirname, '..');
const json = (...p) => JSON.parse(fs.readFileSync(path.join(root, ...p), 'utf8'));
const validate = new Ajv2020({ allErrors: true, allowUnionTypes: true }).compile(json('schema', 'decision-log.schema.json'));
const sample = () => json('examples', 'decision-log.sample.json');
const valid = (log) => assert.ok(validate(log), JSON.stringify(validate.errors, null, 2));

test('the sample log fits the schema and its offsets fit the sample draft', () => {
  const log = sample();
  valid(log);
  const text = fs.readFileSync(path.join(root, 'examples', 'synthetic-ko.txt'), 'utf8').normalize('NFC');
  assert.equal(log.revisions[0].hash, R.sha256(text));
  for (const r of log.records) {
    assert.equal(text.slice(r.target.start, r.target.end), r.target.text);
    assert.equal(r.target.hash, R.sha256(r.target.text));
    assert.deepEqual(r.reversal, R.reversalOf(r.history));
  }
});

test('every kind of rule, action and event produces a valid log', () => {
  const at = (n) => new Date(Date.UTC(2026, 0, 1, 0, n)).toISOString();
  const texts = [
    [fs.readFileSync(path.join(root, 'examples', 'synthetic-ko.txt'), 'utf8').normalize('NFC'), 'ko'],
    [fs.readFileSync(path.join(root, 'examples', 'synthetic-en.txt'), 'utf8').normalize('NFC'), 'en'],
    ['물이 없다. 배가 없었다. 노도 없다. 그리고 밤이 왔다. 다만 소년은 남았다. 검은 물이 돌을 삼켰고 검은 물이 배를 삼켰다.', 'ko'],
  ];
  const seen = new Set();
  for (const [text, lang] of texts) {
    const A = E.analyze(text, lang), groups = E.buildGroups(A), records = R.open(text, groups, 'r1');
    records.forEach((r, i) => {
      r.basis.reasons.forEach((x) => seen.add(x.rule));
      R.decide(r, ['keep', 'revise', 'cut', 'defer'][i % 4], at(1), 'r1');
      if (i % 2) R.decide(r, 'keep', at(2), 'r1');
      if (i % 3 === 0) R.withdraw(r, at(3), 'r1');
    });
    const empty = E.analyze('강이 잠잠해졌다.', 'ko');
    const two = R.carry(records, [], [], '강이 잠잠해졌다.', at(4), 'r2');
    const three = R.carry([], two.past, R.open(text, groups, 'r3'), text, at(5), 'r3');
    const revisions = [R.revision(1, text, A, groups.length, at(0)), R.revision(2, '강이 잠잠해졌다.', empty, 0, at(4)), R.revision(3, text, A, groups.length, at(5))];
    for (const [rows, past] of [[records, []], [[], two.past], [three.records, three.past]]) {
      valid(R.exportLog({ documentId: 'd', kind: 'mine', engineVersion: E.VERSION, revisions, records: rows, past, at: at(6) }));
    }
  }
  for (const rule of 'PORDXTV') assert.ok(seen.has(rule), 'rule ' + rule + ' covered');
});

test('the schema rejects records that contradict themselves', () => {
  const broken = {
    'action and verdict disagree': (r) => { r.decision.verdict = 'accepted'; r.decision.action = 'keep'; },
    'unknown tag': (r) => { r.tags = ['nope']; },
    'name without the character scope': (r) => { r.scope = { level: 'scene', character: '뱃사공' }; },
    'reversed without a reversal': (r) => { r.reversal = { reversed: true, count: 0, last: null }; },
    'missing hash': (r) => { delete r.target.hash; },
    'unknown field': (r) => { r.extra = 1; },
    'action on an event that has none': (r) => { r.history.push({ event: 'withdrawn', action: 'keep', at: r.history[0].at, revision: 'r1' }); },
  };
  for (const [name, spoil] of Object.entries(broken)) {
    const log = sample();
    spoil(log.records.find((r) => r.decision));
    assert.equal(validate(log), false, name);
  }
});
