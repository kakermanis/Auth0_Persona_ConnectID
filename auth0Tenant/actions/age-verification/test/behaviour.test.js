'use strict';
// Behaviour spec, table-driven, through the exported handlers only. Expectations are written from the design
// note (Decisions 1-3), independent of the golden fixture, so the fixture is not the only oracle.
const test = require('node:test');
const assert = require('node:assert/strict');
const { runCase } = require('./golden/harness.js');
const impl = require('../age-verification.js');

const NS = 'https://claims.kitsunekollective.demo/osa/';
const COMM = ['status:community_lounge', 'read:community_lounge', 'write:community_lounge'];
const VAULT = ['status:collectors_vault', 'access:collectors_vault'];
const HELD = { none: { v: [] }, e16: { v: ['16plus_estimated'] }, v16: { v: ['16plus_verified'] }, e18: { v: ['18plus_estimated'] }, v18: { v: ['18plus_verified'] } };
const OFF = { '16plus_estimated': false, '16plus_verified': false, '18plus_estimated': false, '18plus_verified': false };

const claimsOf = (raw) => Object.fromEntries(raw.calls.filter((c) => c.op === 'accessToken.setCustomClaim').map((c) => c.args));
const removed = (raw) => raw.calls.filter((c) => c.op === 'transaction.removeTargetScope').map((c) => c.args[0]).sort();
const redirects = (raw) => raw.calls.filter((c) => c.op === 'redirect.sendUserTo');
const posts = (raw) => raw.fetches.filter((f) => f.method === 'POST');
const metaSets = (raw) => raw.calls.filter((c) => c.op === 'transaction.setMetadata');
// TEMPORARY: the Action emits live-test debug lines (persona_create_start, _success, persona_redirecting); remove this filter with them.
const DEBUG_LOG = /^age-verification (outcome=persona_(create_start|create_inquiry_success|redirecting)|DEBUG )/;
const debugLines = (raw) => raw.logs.map((l) => l.text).filter((t) => t.startsWith('age-verification DEBUG '));
const logLines = (raw) => raw.logs.map((l) => l.text).filter((t) => !DEBUG_LOG.test(t));
const RECORD = NS + 'record';
const idClaims = (raw) => raw.calls.filter((c) => c.op === 'idToken.setCustomClaim').map((c) => c.args);
const idRecord = (raw) => (idClaims(raw)[0] || [])[1];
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
    assert.equal(raw.fetches.length, want.redirects);
    if (want.removed) assert.deepEqual(removed(raw), want.removed);
    if (want.claims === false) assert.equal(raw.calls.some((x) => x.op === 'accessToken.setCustomClaim'), false);
  });
}

const CREATED = 'inq_CREATED1';
const execCase = (c) => runCase({ kind: 'execute', aud: 'C', protocol: 'oidc-basic-profile', held: HELD.none, scopes: COMM, ...c }, impl);

test('execute: Community creates one inquiry with the 16+ template and reference-id = user_id', async () => {
  const { raw } = await execCase({});
  assert.equal(posts(raw).length, 1);
  assert.equal(raw.fetches.length, 1);
  assert.equal(posts(raw)[0].url, 'https://api.withpersona.com/api/v1/inquiries');
  assert.deepEqual(posts(raw)[0].body, { data: { attributes: { 'inquiry-template-id': 'itmpl_SYNTHETIC16PLUS', 'reference-id': 'auth0|SYNTHETICUSER0001' } } });
});
test('execute: Vault creates one inquiry with the 18+ template and the same reference-id rule', async () => {
  const { raw } = await execCase({ aud: 'V', scopes: VAULT });
  assert.equal(posts(raw).length, 1);
  assert.deepEqual(posts(raw)[0].body, { data: { attributes: { 'inquiry-template-id': 'itmpl_SYNTHETIC18PLUS', 'reference-id': 'auth0|SYNTHETICUSER0001' } } });
});
test('execute: create call uses bearer auth, kebab inflection and a timeout signal', async () => {
  const { raw } = await execCase({});
  const post = posts(raw)[0];
  assert.equal(post.headers.Authorization, '<REDACTED>');
  assert.equal(post.headers['Key-Inflection'], 'kebab');
  assert.equal(post.timeoutSignal, true);
});
test('execute: redirect goes to the Persona Auth0 integration endpoint with inquiry-id and auth0-domain only', async () => {
  for (const [aud, scopes] of [['C', COMM], ['V', VAULT]]) {
    const { raw } = await execCase({ aud, scopes });
    assert.equal(redirects(raw).length, 1);
    assert.deepEqual(redirects(raw)[0].args, ['https://withpersona.com/integrations/auth0-verify', { query: { 'inquiry-id': CREATED, 'auth0-domain': 'tenant.example.auth0.com' } }]);
  }
});
test('execute: auth0-domain follows event.request.hostname (custom domain and tenant domain)', async () => {
  for (const hostname of ['login.kitsune.example', 'tenant.example.auth0.com']) {
    const { raw } = await execCase({ hostname });
    assert.equal(redirects(raw)[0].args[1].query['auth0-domain'], hostname);
  }
});
test('execute: the created inquiry id is stored in transaction metadata once, strictly before the redirect', async () => {
  const { raw } = await execCase({});
  assert.deepEqual(metaSets(raw).map((c) => c.args), [['persona_inquiry_id', CREATED]]);
  const ops = raw.calls.map((c) => c.op);
  assert.ok(ops.indexOf('transaction.setMetadata') < ops.indexOf('redirect.sendUserTo'));
});
test('execute: a satisfied level makes no create call and sets no metadata', async () => {
  const { raw } = await execCase({ held: HELD.e16 });
  assert.equal(raw.fetches.length, 0);
  assert.equal(metaSets(raw).length, 0);
});

const createFailures = {
  'HTTP 500': { status: 500 }, 'HTTP 422': { status: 422 }, 'network error': { throws: true }, timeout: { timeout: true },
  'unparseable body': { jsonThrows: true }, 'empty body': { body: {} }, 'null body': { body: null }, 'missing data.id': { body: { data: {} } },
  'non-string id': { id: 5 }, 'id with whitespace': { id: 'inq_a b' }, 'id with URL metacharacters': { id: '../x?y=1' }, 'id over 100 characters': { id: 'a'.repeat(101) },
};
for (const [name, create] of Object.entries(createFailures)) {
  test(`execute: create failure (${name}) fails closed with one generic log line`, async () => {
    const { raw } = await execCase({ create });
    assert.equal(redirects(raw).length, 0);
    assert.equal(metaSets(raw).length, 0);
    assert.deepEqual(removed(raw), ['read:community_lounge', 'write:community_lounge']);
    assert.deepEqual(claimsOf(raw)[NS + 'claims'], OFF);
    assert.equal(raw.thrown, null);
    assert.deepEqual(logLines(raw), ['age-verification outcome=persona_create_failed']);
  });
}
for (const [name, c] of Object.entries({ 'missing PERSONA_API_KEY': { omit: ['apikey'] }, 'missing template secret': { omit: ['secret16'] }, 'missing user_id': { omit: ['user_id'] }, 'missing hostname': { omit: ['hostname'] } })) {
  test(`execute: ${name} fails closed: no create, no redirect, generic log line`, async () => {
    const { raw } = await execCase(c);
    assert.equal(raw.fetches.length, 0);
    assert.equal(redirects(raw).length, 0);
    assert.equal(metaSets(raw).length, 0);
    assert.deepEqual(removed(raw), ['read:community_lounge', 'write:community_lounge']);
    assert.deepEqual(claimsOf(raw)[NS + 'claims'], OFF);
    assert.deepEqual(logLines(raw), ['age-verification outcome=persona_create_failed']);
  });
}
test('execute: canRedirect() false (prompt=none) and refresh each make no create, no metadata, no redirect', async () => {
  for (const c of [{ canRedirect: false }, { protocol: 'oauth2-refresh-token' }, { canRedirect: false, protocol: 'oauth2-refresh-token' }]) {
    const { raw } = await execCase(c);
    assert.equal(raw.fetches.length, 0);
    assert.equal(metaSets(raw).length, 0);
    assert.equal(redirects(raw).length, 0);
    assert.deepEqual(removed(raw), ['read:community_lounge', 'write:community_lounge']);
    assert.deepEqual(logLines(raw), []);
  }
});
test('execute: the API key and response PII never reach logs, metadata, redirect or claims', async () => {
  for (const create of [{ sentinels: true }, { status: 500 }]) {
    const { raw } = await execCase({ create });
    const out = JSON.stringify({ logs: raw.logs, calls: raw.calls });
    assert.ok(!out.includes('sk_test_SENTINEL-RAW-API-KEY-123'));
    assert.ok(!/SENTINEL-(BIRTHDATE|NAME)|sentinel-email/.test(out));
  }
});

// ---- claims minted from stored state (the single mint function). The access token carries osa/claims and
// osa/last_attempt only (Decision 1); the display record is the ID-token claim, tested below.
const mint = [
  ['nobody verified: all four false', HELD.none, OFF],
  ['16plus_estimated', HELD.e16, { ...OFF, '16plus_estimated': true }],
  ['16plus_verified implies 16plus_estimated', HELD.v16, { ...OFF, '16plus_estimated': true, '16plus_verified': true }],
  ['18plus_estimated implies 16plus_estimated and NOT 16plus_verified', HELD.e18, { ...OFF, '16plus_estimated': true, '18plus_estimated': true }],
  ['18plus_verified implies all four', HELD.v18, { '16plus_estimated': true, '16plus_verified': true, '18plus_estimated': true, '18plus_verified': true }],
  ['16plus_verified + 18plus_estimated: union of closures', { v: ['16plus_verified', '18plus_estimated'] }, { ...OFF, '16plus_estimated': true, '16plus_verified': true, '18plus_estimated': true }],
];
for (const [name, held, claims] of mint) {
  test(`mint: ${name}`, async () => {
    const { raw } = await runCase({ kind: 'execute', aud: 'C', protocol: 'oauth2-refresh-token', held, scopes: COMM }, impl);
    assert.deepEqual(claimsOf(raw)[NS + 'claims'], claims);
  });
}
test('mint: the access token carries no osa key other than claims and last_attempt, for every held level, audience and protocol', async () => {
  for (const held of Object.values(HELD)) for (const [aud, scopes] of [['C', COMM], ['V', VAULT]]) for (const protocol of ['oidc-basic-profile', 'oauth2-refresh-token']) {
    const { raw } = await runCase({ kind: 'execute', aud, protocol, held: { ...held, att: { '16plus': 'not_of_age', '18plus': 'inconclusive' } }, scopes, create: { status: 500 } }, impl);
    const keys = Object.keys(claimsOf(raw)).filter((k) => k.startsWith(NS));
    assert.ok(keys.includes(NS + 'claims'));
    assert.ok(keys.every((k) => k === NS + 'claims' || k === NS + 'last_attempt'), keys.join());
    for (const gone of ['acr', 'amr', 'ivm', 'verification', 'record']) assert.ok(!(NS + gone in claimsOf(raw)), gone);
  }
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
    const { raw } = await runCase({ kind: 'continue', aud, protocol: 'oidc-basic-profile', metadata: { persona_inquiry_id: 'inq_SYNTH1' }, held: HELD.none, scopes: aud === 'V' ? VAULT : COMM, fetch: { body } }, impl);
    assert.equal(raw.fetches.length, 1);
    assert.deepEqual(logLines(raw), [`age-verification inquiry=inq_SYNTH1 outcome=${outcome}`]);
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
    ['missing metadata id', { metadata: {} }], ['bad characters', { metadata: { persona_inquiry_id: '../x?y' } }], ['101 characters', { metadata: { persona_inquiry_id: 'a'.repeat(101) } }], ['non-string id', { metadata: { persona_inquiry_id: 5 } }], ['empty id', { metadata: { persona_inquiry_id: '' } }], ['query id only', { metadata: undefined, query: { 'inquiry-id': 'inq_SYNTH1' } }],
    ['network error', { fetch: { throws: true } }], ['HTTP 500', { fetch: { status: 500 } }], ['HTTP 404', { fetch: { status: 404 } }],
    ['unparseable body', { fetch: { jsonThrows: true } }], ['VAULT_MIN_LEVEL invalid', { aud: 'V', vmin: 'bogus' }],
  ];
  for (const [name, c] of exits) {
    const aud = c.aud || 'C';
    const { raw } = await runCase({ kind: 'continue', aud, protocol: 'oidc-basic-profile', metadata: { persona_inquiry_id: 'inq_SYNTH1' }, held: HELD.none, scopes: [], fetch: { body: { vs: [['selfie']] } }, ...c }, impl);
    assert.equal(written(raw).length, 0, name);
    assert.equal(redirects(raw).length, 0, name);
    assert.deepEqual(removed(raw), aud === 'V' ? ['access:collectors_vault'] : ['read:community_lounge', 'write:community_lounge'], name);
    assert.ok(NS + 'claims' in claimsOf(raw), name);
  }
});

test('continue: the inquiry id comes from transaction metadata, never the query string', async () => {
  const run = (c) => runCase({ kind: 'continue', aud: 'C', protocol: 'oidc-basic-profile', held: HELD.none, scopes: COMM, fetch: { body: { vs: [['selfie']] } }, ...c }, impl);
  const forged = { query: { 'inquiry-id': 'inq_FORGED', status: 'completed', 'reference-id': 'auth0|SYNTHETICUSER0001', template: 'itmpl_SYNTHETIC16PLUS' } };
  const a = await run({ metadata: { persona_inquiry_id: 'inq_SYNTH1' }, ...forged });
  assert.equal(a.raw.fetches.length, 1);
  assert.equal(a.raw.fetches[0].url, 'https://api.withpersona.com/api/v1/inquiries/inq_SYNTH1?include=verifications');
  const b = await run({ metadata: undefined, ...forged });
  assert.equal(b.raw.fetches.length, 0);
  assert.equal(written(b.raw).length, 0);
  assert.deepEqual(removed(b.raw), ['read:community_lounge', 'write:community_lounge']);
  assert.deepEqual(claimsOf(b.raw)[NS + 'claims'], OFF);
});
test('continue: an inquiry planted in metadata that belongs to another user writes nothing and mints no level', async () => {
  const { raw } = await runCase({ kind: 'continue', aud: 'C', protocol: 'oidc-basic-profile', held: HELD.none, scopes: COMM, metadata: { persona_inquiry_id: 'inq_OTHER' }, fetch: { body: { vs: [['selfie']], ref: 'other' } } }, impl);
  assert.deepEqual(written(raw)[0].verifications, []);
  assert.deepEqual(removed(raw), ['read:community_lounge', 'write:community_lounge']);
  assert.deepEqual(logLines(raw), ['age-verification inquiry=inq_OTHER outcome=inconclusive']);
});

test('continue: unknown or missing audience denies, with no fetch and no claims', async () => {
  for (const c of [{ aud: 'https://elsewhere' }, { noRS: true }]) {
    const { raw } = await runCase({ kind: 'continue', aud: 'C', protocol: 'oidc-basic-profile', metadata: { persona_inquiry_id: 'inq_SYNTH1' }, held: HELD.none, scopes: COMM, ...c }, impl);
    assert.equal(raw.calls.filter((x) => x.op === 'access.deny').length, 1);
    assert.equal(raw.fetches.length, 0);
    assert.equal(raw.calls.some((x) => x.op === 'accessToken.setCustomClaim'), false);
  }
});

test('continue: stale event.user does not lose earlier records; one whole-osa write; no duplicate for an already-held level', async () => {
  const run = (held, body) => runCase({ kind: 'continue', aud: 'V', protocol: 'oidc-basic-profile', metadata: { persona_inquiry_id: 'inq_SYNTH1' }, held, scopes: VAULT, fetch: { body } }, impl);
  const a = await run({ v: ['16plus_verified'] }, { vs: [['selfie']] });
  assert.deepEqual(written(a.raw)[0].verifications.map((v) => v.level), ['16plus_verified', '18plus_estimated']);
  assert.equal(written(a.raw).length, 1);
  assert.equal(claimsOf(a.raw)[NS + 'claims']['16plus_verified'], true);
  assert.deepEqual(idRecord(a.raw).map((r) => r.level), ['16plus_verified', '18plus_estimated']);
  const b = await run({ v: ['18plus_estimated'] }, { vs: [['selfie']] });
  assert.equal(written(b.raw).length, 0);
});

test('continue: an 18+ success clears both last_attempts; a 16+ success clears only 16plus', async () => {
  const att = { att: { '16plus': 'not_of_age', '18plus': 'inconclusive' }, v: [] };
  const v = await runCase({ kind: 'continue', aud: 'V', protocol: 'oidc-basic-profile', metadata: { persona_inquiry_id: 'inq_SYNTH1' }, held: att, scopes: VAULT, fetch: { body: { vs: [['selfie']] } } }, impl);
  assert.deepEqual(written(v.raw)[0].last_attempts, {});
  const c = await runCase({ kind: 'continue', aud: 'C', protocol: 'oidc-basic-profile', metadata: { persona_inquiry_id: 'inq_SYNTH1' }, held: att, scopes: COMM, fetch: { body: { vs: [['selfie']] } } }, impl);
  assert.deepEqual(Object.keys(written(c.raw)[0].last_attempts), ['18plus']);
});

test('both removal APIs failing: logs scope_removal_failed, still mints all-false claims, never redirects', async () => {
  for (const kind of ['execute', 'continue']) {
    const { raw } = await runCase({ kind, aud: 'C', protocol: 'oauth2-refresh-token', metadata: { persona_inquiry_id: 'inq_SYNTH1' }, held: HELD.none, scopes: COMM, api: ['removeTargetThrows', 'removeScopeThrows'], fetch: { status: 500 } }, impl);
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
  const { raw } = await runCase({ kind: 'continue', aud: 'C', protocol: 'oidc-basic-profile', metadata: { persona_inquiry_id: 'inq_SYNTH1' }, held: HELD.none, scopes: COMM, fetch: { body: { vs: [['selfie']], extra: true } } }, impl);
  assert.equal(raw.fetches.length, 1);
  assert.equal(raw.fetches[0].url, 'https://api.withpersona.com/api/v1/inquiries/inq_SYNTH1?include=verifications');
  assert.equal(raw.fetches[0].method, 'GET');
  assert.equal(raw.fetches[0].headers['Key-Inflection'], 'kebab');
  assert.equal(raw.fetches[0].headers.Authorization, '<REDACTED>');
  assert.ok(!JSON.stringify(raw).includes('sk_test_SENTINEL-RAW-API-KEY-123'));
});

// ---- TEMPORARY reason-code debug lines from onContinuePostLogin (identifiers, booleans and codes only; never values)
const P = 'age-verification DEBUG inquiry=inq_SYNTH1';
const debugCases = [
  ['16+ selfie passes', 'C', { vs: [['selfie']] }, [
    `${P} inquiry_completed=true template_match=true`,
    `${P} verification type=verification/selfie status=passed answer=yes ageCheckPresent=true ageCheckStatus=passed`,
    `${P} threshold=16plus ok=true reason=-`]],
  ['selfie age check missing names the cause by name only', 'C', { vs: [['selfie', { age: null }]] }, [
    `${P} inquiry_completed=true template_match=true`,
    `${P} verification type=verification/selfie status=passed answer=none ageCheckPresent=false ageCheckStatus=none`,
    `${P} threshold=16plus ok=false reason=no_affirmative_result`]],
  ['18+ ConnectID without the connect_id_over_18 field (unpublished template)', 'V', { vs: [['connect']] }, [
    `${P} inquiry_completed=true template_match=true`,
    `${P} verification type=verification/digital-id-connect-id status=passed answer=none fieldPresent=false fieldType=undefined`,
    `${P} threshold=18plus ok=false reason=no_affirmative_result`]],
  ['ConnectID false: field present, typeof only, never the value', 'C', { vs: [['connect']], fields: { connect_id_over_16: false } }, [
    `${P} inquiry_completed=true template_match=true`,
    `${P} verification type=verification/digital-id-connect-id status=passed answer=no fieldPresent=true fieldType=boolean`,
    `${P} threshold=16plus ok=false reason=age_check_negative`]],
  ['ConnectID string value reports typeof string', 'C', { vs: [['connect']], fields: { connect_id_over_16: 'true' } }, [
    `${P} inquiry_completed=true template_match=true`,
    `${P} verification type=verification/digital-id-connect-id status=passed answer=none fieldPresent=true fieldType=string`,
    `${P} threshold=16plus ok=false reason=no_affirmative_result`]],
  ['government ID yields no answer', 'C', { vs: [['gov']] }, [
    `${P} inquiry_completed=true template_match=true`,
    `${P} verification type=verification/government-id status=passed answer=none`,
    `${P} threshold=16plus ok=false reason=no_affirmative_result`]],
  ['inquiry not completed', 'C', { vs: [['selfie']], status: 'pending' }, [
    `${P} inquiry_completed=false template_match=true`,
    `${P} threshold=16plus ok=false reason=not_completed`]],
  ['template mismatch', 'C', { vs: [['selfie']], tpl: 'other' }, [
    `${P} inquiry_completed=true template_match=false`,
    `${P} threshold=16plus ok=false reason=template_mismatch`]],
  ['reference-id mismatch', 'C', { vs: [['selfie']], ref: 'other' }, [
    `${P} inquiry_completed=true template_match=true`,
    `${P} threshold=16plus ok=false reason=reference_id_mismatch`]],
  ['malformed body', 'C', { raw: {} }, [`${P} threshold=16plus ok=false reason=malformed_response`]],
];
for (const [name, aud, body, want] of debugCases) {
  test(`continue debug: ${name}`, async () => {
    const { raw } = await runCase({ kind: 'continue', aud, protocol: 'oidc-basic-profile', metadata: { persona_inquiry_id: 'inq_SYNTH1' }, held: HELD.none, scopes: aud === 'V' ? VAULT : COMM, fetch: { body } }, impl);
    assert.deepEqual(debugLines(raw), want.map((l) => (aud === 'V' ? l.replace('threshold=16plus', 'threshold=18plus') : l)));
  });
}
test('continue debug: no debug line when the id is refused or the fetch fails', async () => {
  for (const c of [{ metadata: {} }, { fetch: { status: 500 } }, { fetch: { throws: true } }]) {
    const { raw } = await runCase({ kind: 'continue', aud: 'C', protocol: 'oidc-basic-profile', metadata: { persona_inquiry_id: 'inq_SYNTH1' }, held: HELD.none, scopes: COMM, ...c }, impl);
    assert.deepEqual(debugLines(raw), []);
  }
});
test('continue debug: lines carry no field value, user id, API key, PII sentinel or hostname', async () => {
  const { raw } = await runCase({ kind: 'continue', aud: 'C', protocol: 'oidc-basic-profile', metadata: { persona_inquiry_id: 'inq_SYNTH1' }, held: HELD.none, scopes: COMM, fetch: { body: { vs: [['selfie'], ['connect'], ['gov']], fields: { connect_id_over_16: true }, extra: true } } }, impl);
  const text = debugLines(raw).join('\n');
  assert.ok(text.length > 0);
  assert.ok(!/SYNTHETICUSER|sk_test|SENTINEL|sentinel|tenant\.example|itmpl_/.test(text));
});

// ---- the ID-token display record (osa/record): at most 8 items, exactly six keys, ID token only
const SIX = ['inquiry_id', 'level', 'method', 'provider', 'verification_types', 'verified_at'];
const AT = '2026-10-14T00:00:00.000Z';
const stored = (i, over = {}) => ({ level: '16plus_estimated', provider: 'persona', method: 'selfie', template_id: 'itmpl_x', inquiry_id: `inq_ABC${i}`, verification_types: ['verification/selfie'], verified_at: AT, ...over });
const asRecord = (r) => ({ level: r.level, method: r.method, provider: r.provider, verification_types: r.verification_types, verified_at: r.verified_at, inquiry_id: r.inquiry_id });
const run = (osaRaw, extra = {}) => runCase({ kind: 'execute', aud: 'C', protocol: 'oauth2-refresh-token', held: HELD.none, osaRaw: { verifications: osaRaw }, scopes: COMM, ...extra }, impl);

test('id token record: a verified holder gets exactly the six keys, on the ID token only, on refresh and interactive logins', async () => {
  for (const protocol of ['oauth2-refresh-token', 'oidc-basic-profile']) {
    const { raw } = await run([stored(1, { level: '16plus_verified', method: 'connectid', verification_types: ['verification/digital-id-connect-id'] })], { protocol });
    assert.deepEqual(idClaims(raw), [[RECORD, [{ level: '16plus_verified', method: 'connectid', provider: 'persona', verification_types: ['verification/digital-id-connect-id'], verified_at: AT, inquiry_id: 'inq_ABC1' }]]]);
    assert.deepEqual(Object.keys(idRecord(raw)[0]).sort(), SIX);
    assert.ok(!(RECORD in claimsOf(raw)));
  }
});
test('id token record: one item per stored record in stored order; template_id, attempts, outcome and threshold never appear', async () => {
  const { raw } = await run([stored(1), stored(2, { level: '18plus_estimated' })], { aud: 'V', scopes: VAULT, osaRaw: { verifications: [stored(1), stored(2, { level: '18plus_estimated' })], last_attempts: { '16plus': { outcome: 'not_of_age', inquiry_id: 'inq_SECRET', template_id: 'itmpl_x', attempted_at: 'n' } } } });
  assert.deepEqual(idRecord(raw).map((r) => r.level), ['16plus_estimated', '18plus_estimated']);
  assert.ok(!/template_id|itmpl_|last_attempt|outcome|threshold|not_of_age|inq_SECRET|attempted_at|reference/.test(JSON.stringify(idClaims(raw))));
});
test('id token record: absent (not set at all) when there are no records, even with a recorded attempt', async () => {
  for (const held of [HELD.none, { v: [], att: { '16plus': 'not_of_age' } }]) for (const protocol of ['oauth2-refresh-token', 'oidc-basic-profile']) {
    const { raw } = await runCase({ kind: 'execute', aud: 'C', protocol, held, scopes: COMM, create: { status: 500 } }, impl);
    assert.deepEqual(idClaims(raw), []);
  }
});
test('id token record: a plain audience-less login sets it from the stored value, with no access-token claims', async () => {
  const { raw } = await runCase({ kind: 'execute', noRS: true, protocol: 'oidc-basic-profile', held: HELD.e16, scopes: ['openid'] }, impl);
  assert.equal(idRecord(raw).length, 1);
  assert.equal(raw.calls.some((c) => c.op === 'accessToken.setCustomClaim'), false);
});
test('id token record: capped at 8 items; items that fail a guard do not use up a slot', async () => {
  const many = await run(Array.from({ length: 12 }, (_, i) => stored(i)));
  assert.equal(idRecord(many.raw).length, 8);
  const mixed = await run([null, stored(1, { level: 'bogus' }), ...Array.from({ length: 9 }, (_, i) => stored(i))]);
  assert.equal(idRecord(mixed.raw).length, 8);
});
test('id token record guard: level must be one of the four names or the item is dropped', async () => {
  const { raw } = await run([stored(1, { level: '21plus_verified' }), stored(2, { level: undefined }), stored(3)]);
  assert.deepEqual(idRecord(raw).map((r) => r.inquiry_id), ['inq_ABC3']);
});
test('id token record guard: method and provider come from closed sets, otherwise the item is dropped', async () => {
  const { raw } = await run([stored(1, { method: 'face' }), stored(2, { method: 5 }), stored(3, { method: 'x'.repeat(40) }), stored(4, { provider: 'okta' }), stored(5, { provider: 5 }), stored(6, { method: 'government_id', level: '18plus_verified' }), stored(7, { method: 'connectid' })]);
  assert.deepEqual(idRecord(raw).map((r) => r.inquiry_id), ['inq_ABC6', 'inq_ABC7']);
});
test('id token record guard: verified_at must be an ISO-8601 date-time of at most 40 characters that parses, otherwise the item is dropped', async () => {
  const bad = ['not a date', null, 5, '2026-10-14', '2026-13-45T00:00:00.000Z', AT + 'x'.repeat(40)];
  const { raw } = await run([...bad.map((v, i) => stored(i, { verified_at: v })), stored(9), stored(8, { verified_at: '2026-10-14T01:02:03+10:00' })]);
  assert.deepEqual(idRecord(raw).map((r) => r.inquiry_id), ['inq_ABC9', 'inq_ABC8']);
});
test('id token record guard: a bad inquiry_id is omitted and the item is kept', async () => {
  const { raw } = await run([stored(1, { inquiry_id: 'inq_a_b' }), stored(2, { inquiry_id: 'abc' }), stored(3, { inquiry_id: 5 }), stored(4, { inquiry_id: 'inq_' }), stored(5, { inquiry_id: 'inq_' + 'a'.repeat(61) }), stored(6, { inquiry_id: undefined }), stored(7, { inquiry_id: 'inq_' + 'a'.repeat(60) })]);
  const out = idRecord(raw);
  assert.equal(out.length, 7);
  assert.deepEqual(out.map((r) => 'inquiry_id' in r), [false, false, false, false, false, false, true]);
  for (const r of out.slice(0, 6)) assert.deepEqual(Object.keys(r).sort(), SIX.filter((k) => k !== 'inquiry_id'));
});
test('id token record guard: verification_types keeps at most 5 entries of verification/<slug> up to 64 characters; others are dropped and the array may be empty', async () => {
  const { raw } = await run([
    stored(1, { verification_types: ['verification/selfie', 'phone', 5, null, 'verification/UPPER', 'verification/' + 'a'.repeat(60), 'verification/a b'] }),
    stored(2, { verification_types: ['verification/a', 'verification/b', 'verification/c', 'verification/d', 'verification/e', 'verification/f', 'verification/g'] }),
    stored(3, { verification_types: 'verification/selfie' }),
    stored(4, { verification_types: undefined }),
    stored(5, { verification_types: ['nope'] }),
  ]);
  const out = idRecord(raw);
  assert.deepEqual(out[0].verification_types, ['verification/selfie']);
  assert.deepEqual(out[1].verification_types, ['verification/a', 'verification/b', 'verification/c', 'verification/d', 'verification/e']);
  assert.deepEqual(out.slice(2).map((r) => r.verification_types), [[], [], []]);
});
test('id token record: /continue builds it from the value just written, not the pre-write snapshot', async () => {
  const { raw } = await runCase({ kind: 'continue', aud: 'C', protocol: 'oidc-basic-profile', metadata: { persona_inquiry_id: 'inq_SYNTH1' }, held: HELD.none, scopes: COMM, fetch: { body: { vs: [['selfie']] } } }, impl);
  assert.deepEqual(idRecord(raw), [{ level: '16plus_estimated', method: 'selfie', provider: 'persona', verification_types: ['verification/selfie'], verified_at: '2026-10-14T01:02:03.000Z', inquiry_id: 'inq_SYNTH1' }]);
});
test('id token record: /continue failure paths still set it from the stored value, and a failed attempt adds nothing', async () => {
  const stored = await runCase({ kind: 'continue', aud: 'V', protocol: 'oidc-basic-profile', metadata: {}, held: HELD.e18, scopes: VAULT }, impl);
  assert.deepEqual(idRecord(stored.raw).map((r) => r.level), ['18plus_estimated']);
  const failed = await runCase({ kind: 'continue', aud: 'C', protocol: 'oidc-basic-profile', metadata: { persona_inquiry_id: 'inq_SYNTH1' }, held: HELD.none, scopes: COMM, fetch: { body: { vs: [['selfie', { age: 'failed' }]] } } }, impl);
  assert.deepEqual(idClaims(failed.raw), []);
});
test('id token record: if the ID token API fails or is absent only that claim is lost; access claims and scopes are unaffected', async () => {
  for (const m of ['idTokenThrows', 'idTokenAbsent']) {
    const { raw } = await runCase({ kind: 'execute', aud: 'C', protocol: 'oauth2-refresh-token', held: HELD.e16, scopes: COMM, api: [m] }, impl);
    assert.equal(raw.thrown, null);
    assert.equal(claimsOf(raw)[NS + 'claims']['16plus_estimated'], true);
    assert.deepEqual(removed(raw), []);
    assert.deepEqual(raw.logs.map((l) => l.text), ['age-verification outcome=id_token_claim_failed']);
  }
});
