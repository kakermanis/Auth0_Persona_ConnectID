'use strict';
// Behaviour spec, table-driven, through the exported handlers only. Expectations are written from the design
// note (Decisions 1-3), independent of the golden fixture, so the fixture is not the only oracle.
const test = require('node:test');
const assert = require('node:assert/strict');
const { runCase } = require('./golden/harness.js');
const impl = require('../age-verification.js');

const NS = 'https://claims.kitsunekollective.demo/osa/';
const ACR = (part, t, a) => `urn:kitsunekollective:au:osa:2021:${part}:${t}:${a}`;
const COMM = ['status:community_lounge', 'read:community_lounge', 'write:community_lounge'];
const VAULT = ['status:collectors_vault', 'access:collectors_vault'];
const HELD = { none: { v: [] }, e16: { v: ['16plus_estimated'] }, v16: { v: ['16plus_verified'] }, e18: { v: ['18plus_estimated'] }, v18: { v: ['18plus_verified'] } };
const OFF = { '16plus_estimated': false, '16plus_verified': false, '18plus_estimated': false, '18plus_verified': false };

const claimsOf = (raw) => Object.fromEntries(raw.calls.filter((c) => c.op === 'accessToken.setCustomClaim').map((c) => c.args));
const removed = (raw) => raw.calls.filter((c) => c.op === 'transaction.removeTargetScope').map((c) => c.args[0]).sort();
const redirects = (raw) => raw.calls.filter((c) => c.op === 'redirect.sendUserTo');
const written = (raw) => raw.calls.filter((c) => c.op === 'user.setAppMetadata').map((c) => c.args[1]);

// ---- onExecutePostLogin decision table
const exec = [
  ['status scope only never redirects or reaches Persona', { held: HELD.none, scopes: ['status:community_lounge'] }, { redirects: 0 }],
  ['gated + level held: grant (nothing removed), no redirect', { held: HELD.e16, scopes: COMM }, { redirects: 0, removed: [] }],
  ['gated + level held on refresh: grant', { held: HELD.v18, scopes: COMM, protocol: 'oauth2-refresh-token' }, { redirects: 0, removed: [] }],
  ['gated + unmet + interactive: exactly one redirect, nothing removed yet', { held: HELD.none, scopes: COMM }, { redirects: 1, removed: [] }],
  ['gated + unmet + refresh: never redirect, all own gated scopes removed', { held: HELD.none, scopes: COMM, protocol: 'oauth2-refresh-token' }, { redirects: 0, removed: ['read:community_lounge', 'write:community_lounge'] }],
  ['unmet + EMPTY requested_scopes on refresh: still removes all own gated scopes', { held: HELD.none, scopes: [], protocol: 'oauth2-refresh-token' }, { redirects: 0, removed: ['read:community_lounge', 'write:community_lounge'] }],
  ['unmet + undefined requested_scopes on refresh: still removes all own gated scopes', { held: HELD.none, scopes: undefined, protocol: 'oauth2-refresh-token' }, { redirects: 0, removed: ['read:community_lounge', 'write:community_lounge'] }],
  ['16plus_verified holder is NOT enough for the Vault (incomparable): redirect', { aud: 'V', held: HELD.v16, scopes: VAULT }, { redirects: 1 }],
  ['18plus_estimated holder satisfies the Vault: no redirect', { aud: 'V', held: HELD.e18, scopes: VAULT }, { redirects: 0, removed: [] }],
  ['18plus_estimated holder satisfies Community by closure: no redirect', { held: HELD.e18, scopes: COMM }, { redirects: 0, removed: [] }],
  ['Vault with VAULT_MIN_LEVEL missing fails closed: no redirect, scope removed (even for 18plus_verified)', { aud: 'V', omit: ['vmin'], held: HELD.v18, scopes: VAULT }, { redirects: 0, removed: ['access:collectors_vault'] }],
  ['Vault with VAULT_MIN_LEVEL garbage fails closed', { aud: 'V', vmin: 'bogus', held: HELD.none, scopes: VAULT }, { redirects: 0, removed: ['access:collectors_vault'] }],
  ['VAULT_MIN_LEVEL=18plus_verified: an 18plus_estimated holder is redirected', { aud: 'V', vmin: '18plus_verified', held: HELD.e18, scopes: VAULT }, { redirects: 1 }],
  ['plain audience-less login: nothing minted, no redirect', { noRS: true, held: HELD.none, scopes: ['openid'] }, { redirects: 0, claims: false }],
  ['unknown audience with a gated scope requested: never redirects, gated scope removed', { aud: 'https://elsewhere', held: HELD.v18, scopes: COMM }, { redirects: 0, removed: ['read:community_lounge', 'write:community_lounge'] }],
  ['held + foreign gated scope requested: foreign scope is removed', { held: HELD.e16, scopes: [...COMM, 'access:collectors_vault'] }, { redirects: 0, removed: ['access:collectors_vault'] }],
  ['redirect fails closed without user_id', { held: HELD.none, scopes: COMM, omit: ['user_id'] }, { redirects: 0, removed: ['read:community_lounge', 'write:community_lounge'] }],
  ['redirect fails closed without the template secret', { held: HELD.none, scopes: COMM, omit: ['secret16'] }, { redirects: 0, removed: ['read:community_lounge', 'write:community_lounge'] }],
];
for (const [name, c, want] of exec) {
  test(`execute: ${name}`, async () => {
    const { raw } = await runCase({ kind: 'execute', aud: 'C', protocol: 'oidc-basic-profile', ...c }, impl);
    assert.equal(redirects(raw).length, want.redirects);
    assert.equal(raw.fetches.length, 0);
    if (want.removed) assert.deepEqual(removed(raw), want.removed);
    if (want.claims === false) assert.equal(raw.calls.some((x) => x.op === 'accessToken.setCustomClaim'), false);
  });
}

test('execute: redirect carries the template, reference-id = user_id and the /continue return', async () => {
  for (const [aud, scopes, tpl] of [['C', COMM, 'itmpl_SYNTHETIC16PLUS'], ['V', VAULT, 'itmpl_SYNTHETIC18PLUS']]) {
    const { raw } = await runCase({ kind: 'execute', aud, protocol: 'oidc-basic-profile', held: HELD.none, scopes }, impl);
    const u = new URL(redirects(raw)[0].args[0]);
    assert.equal(u.origin + u.pathname, 'https://inquiry.withpersona.com/verify');
    assert.equal(u.searchParams.get('inquiry-template-id'), tpl);
    assert.equal(u.searchParams.get('reference-id'), 'auth0|SYNTHETICUSER0001');
    assert.equal(u.searchParams.get('redirect-uri'), 'https://tenant.example.auth0.com/continue');
  }
});

// ---- claims minted from stored state (the single mint function)
const mint = [
  ['nobody verified: all false, no acr/amr/ivm, empty verification', HELD.none, OFF, undefined],
  ['16plus_estimated', HELD.e16, { ...OFF, '16plus_estimated': true }, ACR('part4a', '16plus', 'estimated')],
  ['16plus_verified implies 16plus_estimated', HELD.v16, { ...OFF, '16plus_estimated': true, '16plus_verified': true }, ACR('part4a', '16plus', 'verified')],
  ['18plus_estimated implies 16plus_estimated and NOT 16plus_verified', HELD.e18, { ...OFF, '16plus_estimated': true, '18plus_estimated': true }, ACR('part9', '18plus', 'estimated')],
  ['18plus_verified implies all four', HELD.v18, { '16plus_estimated': true, '16plus_verified': true, '18plus_estimated': true, '18plus_verified': true }, ACR('part9', '18plus', 'verified')],
  ['16plus_verified + 18plus_estimated: union, provenance 18plus_estimated (precedence)', { v: ['16plus_verified', '18plus_estimated'] }, { ...OFF, '16plus_estimated': true, '16plus_verified': true, '18plus_estimated': true }, ACR('part9', '18plus', 'estimated')],
  ['ACR regression: 18plus_verified holder asking for Community mints the 18plus_verified ACR', HELD.v18, { '16plus_estimated': true, '16plus_verified': true, '18plus_estimated': true, '18plus_verified': true }, ACR('part9', '18plus', 'verified')],
];
for (const [name, held, claims, acr] of mint) {
  test(`mint: ${name}`, async () => {
    const { raw } = await runCase({ kind: 'execute', aud: 'C', protocol: 'oauth2-refresh-token', held, scopes: COMM }, impl);
    const c = claimsOf(raw);
    assert.deepEqual(c[NS + 'claims'], claims);
    assert.equal(c[NS + 'acr'], acr);
    assert.equal(NS + 'acr' in c, acr !== undefined);
    assert.ok(!('acr' in c) && !('amr' in c), 'literal acr/amr never set');
    if (held.v.length === 0) assert.deepEqual(c[NS + 'verification'], []);
  });
}
test('mint: method claims (selfie -> amr facliv; connectid -> amr [] + ivm connectid)', async () => {
  const sel = claimsOf((await runCase({ kind: 'execute', aud: 'C', protocol: 'oauth2-refresh-token', held: HELD.e16, scopes: COMM }, impl)).raw);
  assert.deepEqual(sel[NS + 'amr'], ['facliv']);
  assert.ok(!(NS + 'ivm' in sel));
  const cid = claimsOf((await runCase({ kind: 'execute', aud: 'C', protocol: 'oauth2-refresh-token', held: HELD.v16, scopes: COMM }, impl)).raw);
  assert.deepEqual(cid[NS + 'amr'], []);
  assert.deepEqual(cid[NS + 'ivm'], ['connectid']);
});
test('mint: osa/last_attempt is {threshold, outcome} only, for the requested threshold, only while unmet', async () => {
  const att = (v, a) => runCase({ kind: 'execute', aud: 'C', protocol: 'oauth2-refresh-token', held: { v, att: a }, scopes: COMM }, impl).then((r) => claimsOf(r.raw)[NS + 'last_attempt']);
  assert.deepEqual(await att([], { '16plus': 'not_of_age' }), { threshold: '16plus', outcome: 'not_of_age' });
  assert.equal(await att([], { '18plus': 'not_of_age' }), undefined);
  assert.equal(await att(['16plus_estimated'], { '16plus': 'not_of_age' }), undefined);
});

// ---- onContinuePostLogin: the Persona evaluation, end to end
// [name, audience, inquiry body spec, expected level (null = none), expected log outcome]
const cont = [
  ['16+ selfie passes -> 16plus_estimated / selfie', 'C', { vs: [['selfie']] }, ['16plus_estimated', 'selfie'], 'verified'],
  ['16+ ConnectID true -> 16plus_verified / connectid', 'C', { vs: [['connect']], fields: { connect_id_over_16: true } }, ['16plus_verified', 'connectid'], 'verified'],
  ['18+ selfie -> 18plus_estimated', 'V', { vs: [['selfie']] }, ['18plus_estimated', 'selfie'], 'verified'],
  ['18+ ConnectID reads connect_id_over_18 -> 18plus_verified', 'V', { vs: [['connect']], fields: { connect_id_over_18: true } }, ['18plus_verified', 'connectid'], 'verified'],
  ['selfie + ConnectID both qualify: verified wins', 'C', { vs: [['selfie'], ['connect']], fields: { connect_id_over_16: true } }, ['16plus_verified', 'connectid'], 'verified'],
  ['ConnectID first, selfie second: verified still wins', 'C', { vs: [['connect'], ['selfie']], fields: { connect_id_over_16: true } }, ['16plus_verified', 'connectid'], 'verified'],
  ['government ID + selfie: only the selfie counts (estimated)', 'C', { vs: [['gov'], ['selfie']] }, ['16plus_estimated', 'selfie'], 'verified'],
  ['selfie age check failed -> not_of_age, no level', 'C', { vs: [['selfie', { age: 'failed' }]] }, null, 'not_of_age'],
  ['ConnectID false -> not_of_age, no level', 'C', { vs: [['connect']], fields: { connect_id_over_16: false } }, null, 'not_of_age'],
  ['selfie age check missing -> inconclusive', 'C', { vs: [['selfie', { age: null }]] }, null, 'inconclusive'],
  ['selfie verification not passed -> inconclusive', 'C', { vs: [['selfie', { status: 'failed' }]] }, null, 'inconclusive'],
  ['ConnectID field non-boolean -> inconclusive', 'C', { vs: [['connect']], fields: { connect_id_over_16: 'true' } }, null, 'inconclusive'],
  ['ConnectID verification not passed -> inconclusive', 'C', { vs: [['connect', { status: 'failed' }]], fields: { connect_id_over_16: true } }, null, 'inconclusive'],
  ['government ID alone yields NO level (criterion G)', 'C', { vs: [['gov']] }, null, 'inconclusive'],
  ['government ID with id_age_comparison passed STILL yields no level', 'V', { vs: [['gov', { ageComparison: 'passed' }]] }, null, 'inconclusive'],
  ['failed/failed/passed government IDs yield no level', 'C', { vs: [['gov', { status: 'failed' }], ['gov', { status: 'failed' }], ['gov']] }, null, 'inconclusive'],
  ['inquiry not completed -> inconclusive', 'C', { vs: [['selfie']], status: 'pending' }, null, 'inconclusive'],
  ['reference-id of another user rejected', 'C', { vs: [['selfie']], ref: 'other' }, null, 'inconclusive'],
  ['absent reference-id rejected', 'C', { vs: [['selfie']], ref: 'omit' }, null, 'inconclusive'],
  ['wrong template rejected', 'C', { vs: [['selfie']], tpl: 'other' }, null, 'inconclusive'],
  ['16+ inquiry replayed for the 18+ gate rejected', 'V', { vs: [['selfie']], tpl: 16 }, null, 'inconclusive'],
  ['18+ inquiry replayed for the 16+ gate rejected', 'C', { vs: [['selfie']], tpl: 18 }, null, 'inconclusive'],
  ['malformed body {} -> inconclusive attempt recorded', 'C', { raw: {} }, null, 'inconclusive'],
  ['snake_case top-level keys are not recognised', 'C', { vs: [['selfie']], tweak: 'snakeTop' }, null, 'inconclusive'],
  ['kebab-case field and check names are not recognised', 'C', { vs: [['selfie'], ['connect']], fields: { connect_id_over_16: true }, tweak: 'kebabFields' }, null, 'inconclusive'],
];
for (const [name, aud, body, level, outcome] of cont) {
  test(`continue: ${name}`, async () => {
    const { raw } = await runCase({ kind: 'continue', aud, protocol: 'oidc-basic-profile', query: { 'inquiry-id': 'inq_SYNTH1' }, held: HELD.none, scopes: aud === 'V' ? VAULT : COMM, fetch: { body } }, impl);
    assert.equal(raw.fetches.length, 1);
    assert.equal(raw.logs.length, 1);
    assert.equal(raw.logs[0].text, `age-verification inquiry=inq_SYNTH1 outcome=${outcome}`);
    const osa = written(raw)[0];
    assert.equal(written(raw).length, 1);
    const gated = aud === 'V' ? ['access:collectors_vault'] : ['read:community_lounge', 'write:community_lounge'];
    if (level) {
      assert.deepEqual([osa.verifications[0].level, osa.verifications[0].method], level);
      assert.equal(osa.verifications[0].verified_at, '2026-10-14T01:02:03.000Z');
      assert.deepEqual(removed(raw), []);
    } else {
      assert.deepEqual(osa.verifications, []);
      assert.equal(osa.last_attempts[aud === 'V' ? '18plus' : '16plus'].outcome, outcome);
      assert.deepEqual(removed(raw), gated);
      assert.ok(Object.values(claimsOf(raw)[NS + 'claims']).every((b) => b === false));
    }
    assert.equal(redirects(raw).length, 0);
  });
}

test('continue: every failure exit withholds the gated scopes, mints, never redirects, writes nothing', async () => {
  const exits = [
    ['unreadable inquiry-id', { query: {} }], ['bad characters', { query: { 'inquiry-id': '../x?y' } }], ['101 characters', { query: { 'inquiry-id': 'a'.repeat(101) } }],
    ['network error', { fetch: { throws: true } }], ['HTTP 500', { fetch: { status: 500 } }], ['HTTP 404', { fetch: { status: 404 } }],
    ['unparseable body', { fetch: { jsonThrows: true } }], ['VAULT_MIN_LEVEL invalid', { aud: 'V', vmin: 'bogus' }],
  ];
  for (const [name, c] of exits) {
    const aud = c.aud || 'C';
    const { raw } = await runCase({ kind: 'continue', aud, protocol: 'oidc-basic-profile', query: { 'inquiry-id': 'inq_SYNTH1' }, held: HELD.none, scopes: [], fetch: { body: { vs: [['selfie']] } }, ...c }, impl);
    assert.equal(written(raw).length, 0, name);
    assert.equal(redirects(raw).length, 0, name);
    assert.deepEqual(removed(raw), aud === 'V' ? ['access:collectors_vault'] : ['read:community_lounge', 'write:community_lounge'], name);
    assert.ok(NS + 'claims' in claimsOf(raw), name);
  }
});

test('continue: unknown or missing audience denies, with no fetch and no claims', async () => {
  for (const c of [{ aud: 'https://elsewhere' }, { noRS: true }]) {
    const { raw } = await runCase({ kind: 'continue', aud: 'C', protocol: 'oidc-basic-profile', query: { 'inquiry-id': 'inq_SYNTH1' }, held: HELD.none, scopes: COMM, ...c }, impl);
    assert.equal(raw.calls.filter((x) => x.op === 'access.deny').length, 1);
    assert.equal(raw.fetches.length, 0);
    assert.equal(raw.calls.some((x) => x.op === 'accessToken.setCustomClaim'), false);
  }
});

test('continue: stale event.user does not lose earlier records; one whole-osa write; no duplicate for an already-held level', async () => {
  const run = (held, body) => runCase({ kind: 'continue', aud: 'V', protocol: 'oidc-basic-profile', query: { 'inquiry-id': 'inq_SYNTH1' }, held, scopes: VAULT, fetch: { body } }, impl);
  const a = await run({ v: ['16plus_verified'] }, { vs: [['selfie']] });
  assert.deepEqual(written(a.raw)[0].verifications.map((v) => v.level), ['16plus_verified', '18plus_estimated']);
  assert.equal(written(a.raw).length, 1);
  assert.equal(claimsOf(a.raw)[NS + 'claims']['16plus_verified'], true);
  assert.equal(claimsOf(a.raw)[NS + 'acr'], ACR('part9', '18plus', 'estimated'));
  const b = await run({ v: ['18plus_estimated'] }, { vs: [['selfie']] });
  assert.equal(written(b.raw).length, 0);
});

test('continue: an 18+ success clears both last_attempts; a 16+ success clears only 16plus', async () => {
  const att = { att: { '16plus': 'not_of_age', '18plus': 'inconclusive' }, v: [] };
  const v = await runCase({ kind: 'continue', aud: 'V', protocol: 'oidc-basic-profile', query: { 'inquiry-id': 'inq_SYNTH1' }, held: att, scopes: VAULT, fetch: { body: { vs: [['selfie']] } } }, impl);
  assert.deepEqual(written(v.raw)[0].last_attempts, {});
  const c = await runCase({ kind: 'continue', aud: 'C', protocol: 'oidc-basic-profile', query: { 'inquiry-id': 'inq_SYNTH1' }, held: att, scopes: COMM, fetch: { body: { vs: [['selfie']] } } }, impl);
  assert.deepEqual(Object.keys(written(c.raw)[0].last_attempts), ['18plus']);
});

test('both removal APIs failing: logs scope_removal_failed, still mints all-false claims, never redirects', async () => {
  for (const kind of ['execute', 'continue']) {
    const { raw } = await runCase({ kind, aud: 'C', protocol: 'oauth2-refresh-token', query: { 'inquiry-id': 'inq_SYNTH1' }, held: HELD.none, scopes: COMM, api: ['removeTargetThrows', 'removeScopeThrows'], fetch: { status: 500 } }, impl);
    assert.ok(raw.logs.some((l) => l.text === 'age-verification outcome=scope_removal_failed'));
    assert.deepEqual(claimsOf(raw)[NS + 'claims'], OFF);
    assert.equal(redirects(raw).length, 0);
  }
});

test('removeTargetScope absent: falls back to accessToken.removeScope; addScope never used', async () => {
  const { raw } = await runCase({ kind: 'execute', aud: 'C', protocol: 'oauth2-refresh-token', held: HELD.none, scopes: COMM, api: ['removeTargetAbsent'] }, impl);
  assert.deepEqual(raw.calls.filter((c) => c.op === 'accessToken.removeScope').map((c) => c.args[0]).sort(), ['read:community_lounge', 'write:community_lounge']);
  assert.ok(!raw.calls.some((c) => /addScope|addTargetScope/.test(c.op)));
});

test('Persona request: one GET with bearer + kebab inflection; the raw API key never appears anywhere', async () => {
  const { raw } = await runCase({ kind: 'continue', aud: 'C', protocol: 'oidc-basic-profile', query: { 'inquiry-id': 'inq_SYNTH1' }, held: HELD.none, scopes: COMM, fetch: { body: { vs: [['selfie']], extra: true } } }, impl);
  assert.equal(raw.fetches.length, 1);
  assert.equal(raw.fetches[0].url, 'https://api.withpersona.com/api/v1/inquiries/inq_SYNTH1?include=verifications');
  assert.equal(raw.fetches[0].method, 'GET');
  assert.equal(raw.fetches[0].headers['Key-Inflection'], 'kebab');
  assert.equal(raw.fetches[0].headers.Authorization, '<REDACTED>');
  assert.ok(!JSON.stringify(raw).includes('sk_test_SENTINEL-RAW-API-KEY-123'));
});
