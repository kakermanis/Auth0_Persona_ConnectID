'use strict';
// Golden characterisation suite: the current Action must reproduce the baseline transcripts exactly,
// and every case must satisfy invariants I1-I16. GOLDEN_IMPL overrides the implementation under test.
const test = require('node:test');
const assert = require('node:assert/strict');
const { runCase } = require('./harness.js');
const { cases } = require('./cases.js');
const { violations } = require('./invariants.js');
const fixture = require('./transcripts.json');

const FLOOR = 900;
// Baseline findings (2026-10-15), reported to the owner, NOT fixed here. Shrink-only: each entry asserts the
// violation still happens, so fixing it forces the entry (and the fixture, deliberately) to be removed.
//  - k.fetch.noApiKey: missing PERSONA_API_KEY still calls Persona with 'Bearer undefined'.
//  - k.scopes.foreign: /continue withholds only the audience's own gated scopes, not a requested foreign one.
const KNOWN = { 'k.fetch.noApiKey': 'I9', 'k.scopes.foreign': 'I3' };
const impl = require(process.env.GOLDEN_IMPL || '../../age-verification.js');
const want = new Map(fixture.transcripts.map((t) => [t.id, t.transcript]));

test('case ids equal fixture ids exactly, and the matrix is above the floor', () => {
  assert.ok(cases.length >= FLOOR, `only ${cases.length} cases`);
  assert.equal(new Set(cases.map((c) => c.id)).size, cases.length, 'duplicate case id');
  assert.deepEqual(cases.map((c) => c.id).sort(), [...want.keys()].sort());
});

for (const c of cases) {
  test(`golden ${c.id}`, async () => {
    const { raw, transcript, event, reads } = await runCase(c, impl);
    const v = violations(c, raw, event, reads);
    if (KNOWN[c.id]) assert.ok(v.length > 0 && v.every((x) => x.startsWith(KNOWN[c.id])), 'known finding no longer reproduces: ' + v);
    else assert.deepEqual(v, [], 'invariants');
    assert.deepStrictEqual(JSON.parse(JSON.stringify(transcript)), want.get(c.id));
  });
}
