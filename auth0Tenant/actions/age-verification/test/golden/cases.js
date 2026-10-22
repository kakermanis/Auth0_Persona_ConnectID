'use strict';
// DATA ONLY: the golden case matrix. Interpreted by harness.js. Add a case = add a row; ids must be unique.
const SC = { C: { st: 'status:community_lounge', g: ['read:community_lounge', 'write:community_lounge'] }, V: { st: 'status:collectors_vault', g: ['access:collectors_vault'] } };
const HELD = { none: { v: [] }, e16: { v: ['16plus_estimated'] }, v16: { v: ['16plus_verified'] }, e18: { v: ['18plus_estimated'] }, v18: { v: ['18plus_verified'] }, v16e18: { v: ['16plus_verified', '18plus_estimated'] } };
const PROTO = { int: 'oidc-basic-profile', ref: 'oauth2-refresh-token', und: undefined };
const att = (o, t = '16plus') => ({ ...HELD.none, att: { [t]: o } });
const META = { persona_inquiry_id: 'inq_SYNTH1' };
const cases = [];
const add = (id, c) => cases.push({ id, kind: 'execute', aud: 'C', protocol: PROTO.int, ...c });
const scopesFor = (a, k) => ({ none: [], status: [SC[a].st], gated: SC[a].g, own: [SC[a].st, ...SC[a].g], foreign: [SC[a === 'C' ? 'V' : 'C'].g[0]], mixed: [SC[a].st, ...SC[a].g, SC[a === 'C' ? 'V' : 'C'].g[0]] })[k];

// ---- execute: audience x held x protocol x scopes
for (const a of ['C', 'V']) for (const [h, held] of Object.entries(HELD)) for (const [p, protocol] of Object.entries(PROTO)) for (const s of ['status', 'gated', 'own', 'foreign', 'mixed', 'none'])
  add(`x.${a}.${h}.${p}.${s}`, { aud: a, held, protocol, scopes: scopesFor(a, s) });
// ---- requested_scopes shapes (unverified and satisfied; every protocol)
const odd = { null: null, undefined: undefined, string: 'read:community_lounge', number: 5, object: { a: 1 }, mixedMembers: ['read:community_lounge', 5, null, { x: 1 }, 'write:community_lounge'] };
for (const [n, scopes] of Object.entries(odd)) for (const a of ['C', 'V']) for (const h of ['none', 'e16', 'v18']) for (const [p, protocol] of Object.entries(PROTO))
  add(`scopes.${n}.${a}.${h}.${p}`, { aud: a, held: HELD[h], protocol, scopes: n === 'string' && a === 'V' ? 'access:collectors_vault' : scopes });
// ---- audience: unknown / missing / empty with gated requested
for (const [n, c] of Object.entries({ unknown: { aud: 'https://elsewhere' }, missing: { noRS: true }, empty: { aud: '' }, throws: { rsThrows: true, noRS: true } }))
  for (const [p, protocol] of Object.entries(PROTO)) for (const h of ['none', 'v18']) for (const s of ['own', 'status', 'foreign'])
    add(`aud.${n}.${p}.${h}.${s}`, { ...c, held: HELD[h], protocol, scopes: [...SC.C.g, SC.V.g[0], SC.C.st].slice(s === 'status' ? 3 : s === 'foreign' ? 2 : 0) });
// ---- VAULT_MIN_LEVEL: missing/undefined/null/''/garbage/each level x held x protocol
const vmins = { missing: { omit: ['vmin'] }, undef: { vmin: undefined }, null: { vmin: null }, empty: { vmin: '' }, garbage: { vmin: 'bogus' }, upper: { vmin: '18PLUS_ESTIMATED' }, num: { vmin: 5 }, e16: { vmin: '16plus_estimated' }, v16: { vmin: '16plus_verified' }, e18: { vmin: '18plus_estimated' }, v18: { vmin: '18plus_verified' } };
for (const [n, c] of Object.entries(vmins)) for (const h of ['none', 'e16', 'v16', 'e18', 'v18', 'v16e18']) for (const p of ['int', 'ref']) for (const s of ['own', 'foreign'])
  add(`vmin.${n}.${h}.${p}.${s}`, { aud: 'V', held: HELD[h], protocol: PROTO[p], scopes: s === 'own' ? scopesFor('V', 'own') : [...scopesFor('V', 'own'), SC.C.g[0]], ...c });
add('vmin.garbage.community.mixed', { aud: 'C', vmin: 'bogus', held: HELD.none, scopes: scopesFor('C', 'mixed') });
// ---- redirect needs every input (a missing one fails closed: no create, no redirect)
for (const a of ['C', 'V']) for (const o of ['secret16', 'secret18', 'user_id', 'hostname', 'apikey'])
  add(`redir.omit.${o}.${a}`, { aud: a, held: HELD.none, scopes: scopesFor(a, 'own'), omit: [o] });
for (const [n, c] of Object.entries({ userEmpty: { userId: '' }, userNull: { userId: null }, hostEmpty: { hostname: '' }, secretEmpty: { secrets: { PERSONA_TEMPLATE_ID_16PLUS: '' } }, secretNum: { secrets: { PERSONA_TEMPLATE_ID_16PLUS: 5 } }, keyEmpty: { secrets: { PERSONA_API_KEY: '' } }, userSpecial: { userId: 'auth0|u&x=1 y' }, hostCustom: { hostname: 'login.kitsune.example' } }))
  add(`redir.${n}`, { held: HELD.none, scopes: scopesFor('C', 'own'), ...c });
// ---- inquiry creation (POST) and redirect: success per audience, hostnames, and every create failure mode
for (const a of ['C', 'V']) {
  add(`create.ok.${a}`, { aud: a, held: HELD.none, scopes: scopesFor(a, 'own') });
  add(`create.ok.sentinels.${a}`, { aud: a, held: HELD.none, scopes: scopesFor(a, 'own'), create: { sentinels: true } });
  add(`create.ok.gatedOnly.${a}`, { aud: a, held: HELD.none, scopes: scopesFor(a, 'gated') });
  add(`create.ok.heldLower.${a}`, { aud: a, held: a === 'V' ? HELD.v16 : HELD.none, scopes: scopesFor(a, 'own') });
  add(`create.ok.attempt.${a}`, { aud: a, held: att('not_of_age', a === 'V' ? '18plus' : '16plus'), scopes: scopesFor(a, 'own') });
  add(`create.ok.hostCustom.${a}`, { aud: a, held: HELD.none, scopes: scopesFor(a, 'own'), hostname: 'login.kitsune.example' });
  add(`create.ok.setMetaThrows.${a}`, { aud: a, held: HELD.none, scopes: scopesFor(a, 'own'), api: ['setMetadataThrows'] });
  add(`create.ok.redirectThrows.${a}`, { aud: a, held: HELD.none, scopes: scopesFor(a, 'own'), api: ['redirectThrows'] });
  const failures = {
    s500: { status: 500 }, s404: { status: 404 }, s401: { status: 401 }, s422: { status: 422 }, notOk200: { status: 200, ok: false },
    throws: { throws: true }, timeout: { timeout: true }, jsonThrows: { jsonThrows: true }, retNull: { ret: null },
    bodyNull: { body: null }, bodyEmpty: { body: {} }, bodyStr: { body: 'x' }, bodyArr: { body: [] }, noData: { body: { included: [] } }, dataNoId: { body: { data: {} } },
    idNull: { id: null }, idNum: { id: 5 }, idEmpty: { id: '' }, idSpace: { id: 'inq_a b' }, idMeta: { id: '../x?y=1&z=2' }, idLong101: { id: 'a'.repeat(101) }, idWhitespace: { id: ' inq_X ' },
  };
  for (const [n, f] of Object.entries(failures)) add(`create.fail.${n}.${a}`, { aud: a, held: HELD.none, scopes: scopesFor(a, 'own'), create: f });
  // no create and no redirect when a redirect is impossible
  for (const [p, protocol] of Object.entries(PROTO)) add(`create.noRedirect.${p}.${a}`, { aud: a, held: HELD.none, scopes: scopesFor(a, 'own'), protocol, canRedirect: false });
  add(`create.noRedirect.held.${a}`, { aud: a, held: HELD.v18, scopes: scopesFor(a, 'own'), canRedirect: false });
  add(`create.noRedirect.status.${a}`, { aud: a, held: HELD.none, scopes: scopesFor(a, 'status'), canRedirect: false });
}
// canRedirect false and refresh: still no create
add('create.noRedirect.refresh.C', { held: HELD.none, scopes: scopesFor('C', 'own'), protocol: PROTO.ref, canRedirect: false });
// the create failure leaves the gated scope withheld even when a lower level is held (mint what is held)
add('create.fail.heldLower.V', { aud: 'V', held: HELD.v16, scopes: scopesFor('V', 'own'), create: { status: 500 } });
// ---- corrupt stored shapes and last_attempts
const corrupt = { osaNull: { osaRaw: null }, osaString: { osaRaw: 'x' }, osaArray: { osaRaw: [] }, vString: { osaRaw: { verifications: 'x' } }, vJunk: { osaRaw: { verifications: [null, 5, { level: 'bogus' }, { level: '16plus_estimated' }] } }, metaNull: { meta: null }, metaUndef: { meta: undefined }, metaOsaStr: { meta: { osa: 'x' } }, noMeta: { meta: {} } };
for (const [n, c] of Object.entries(corrupt)) for (const p of ['int', 'ref']) add(`corrupt.${n}.${p}`, { protocol: PROTO[p], scopes: scopesFor('C', 'own'), ...c });
for (const [n, held] of Object.entries({ unmet16: att('not_of_age'), unmet16i: att('inconclusive'), badOutcome: att('weird'), other18only: att('not_of_age', '18plus'), metL: { v: ['16plus_estimated'], att: { '16plus': 'not_of_age' } }, metV: { v: ['18plus_estimated'], att: { '18plus': 'not_of_age', '16plus': 'inconclusive' } }, both: { v: [], att: { '16plus': 'not_of_age', '18plus': 'inconclusive' } } }))
  for (const a of ['C', 'V']) for (const p of ['int', 'ref']) add(`att.${n}.${a}.${p}`, { aud: a, held, protocol: PROTO[p], scopes: scopesFor(a, 'own') });
// ---- api failure modes
for (const m of ['removeTargetThrows', 'removeTargetAbsent', 'removeScopeThrows', 'removeScopeAbsent', 'setClaimThrows', 'redirectThrows', 'setMetadataThrows'])
  for (const p of ['int', 'ref']) for (const h of ['none', 'e16']) add(`api.${m}.${p}.${h}`, { api: [m], held: HELD[h], protocol: PROTO[p], scopes: scopesFor('C', 'own') });
for (const both of [['removeTargetThrows', 'removeScopeThrows'], ['removeTargetAbsent', 'removeScopeAbsent'], ['removeTargetThrows', 'removeScopeAbsent'], ['removeTargetAbsent', 'removeScopeThrows']])
  for (const p of ['int', 'ref']) for (const a of ['C', 'V']) add(`api.both.${both.join('+')}.${p}.${a}`, { api: both, aud: a, held: HELD.none, protocol: PROTO[p], scopes: scopesFor(a, 'own') });
add('api.removeTargetThrows+setClaimThrows', { api: ['removeTargetThrows', 'removeScopeThrows', 'setClaimThrows'], held: HELD.none, protocol: PROTO.ref, scopes: scopesFor('C', 'own') });

// ---- ID-token display record (osa/record): six keys, cap 8, per-field guards, failure of the claim only
const validRec = (i) => ({ level: '16plus_estimated', provider: 'persona', method: 'selfie', template_id: 'itmpl_x', inquiry_id: 'inq_ABC' + i, verification_types: ['verification/selfie'], verified_at: '2026-10-14T00:00:00.000Z' });
const idrec = (name, verifications, extra = {}) => {
  for (const p of ['int', 'ref']) add(`idrec.${name}.${p}`, { protocol: PROTO[p], scopes: scopesFor('C', 'own'), osaRaw: { verifications }, ...extra });
};
idrec('valid', [validRec(1)]);
idrec('cap9', Array.from({ length: 9 }, (_, i) => validRec(i)));
idrec('cap25', Array.from({ length: 25 }, (_, i) => validRec(i)));
idrec('junkItems', [null, 5, 'x', [], { level: 'bogus' }, { level: '16plus_estimated' }, validRec(4)]);
idrec('levelBad', [{ ...validRec(1), level: '21plus_verified' }, validRec(2)]);
idrec('methodUnknown', [{ ...validRec(1), method: 'face' }, { ...validRec(2), method: 5 }, { ...validRec(3), method: undefined }, validRec(4)]);
idrec('methodAll', [{ ...validRec(1), method: 'connectid', level: '16plus_verified' }, { ...validRec(2), method: 'government_id', level: '18plus_verified' }]);
idrec('providerUnknown', [{ ...validRec(1), provider: 'okta' }, { ...validRec(2), provider: 5 }, validRec(3)]);
idrec('verifiedAtBad', [{ ...validRec(1), verified_at: 'not a date' }, { ...validRec(2), verified_at: null }, { ...validRec(3), verified_at: '2026-10-14' }, { ...validRec(4), verified_at: '2026-10-14T00:00:00.000Z' + 'x'.repeat(40) }, validRec(5)]);
idrec('inquiryBad', [{ ...validRec(1), inquiry_id: 'inq_a_b' }, { ...validRec(2), inquiry_id: 'abc123' }, { ...validRec(3), inquiry_id: 5 }, { ...validRec(4), inquiry_id: 'inq_' }, { ...validRec(5), inquiry_id: 'inq_' + 'a'.repeat(61) }, { ...validRec(6), inquiry_id: undefined }]);
idrec('inquiryLong64', [{ ...validRec(1), inquiry_id: 'inq_' + 'a'.repeat(60) }]);
idrec('typesBad', [{ ...validRec(1), verification_types: ['verification/selfie', 'phone', 5, null, 'verification/UPPER', 'verification/' + 'a'.repeat(60)] }, { ...validRec(2), verification_types: 'verification/selfie' }, { ...validRec(3), verification_types: undefined }]);
idrec('typesOver5', [{ ...validRec(1), verification_types: ['verification/a', 'verification/b', 'verification/c', 'verification/d', 'verification/e', 'verification/f', 'verification/g'] }]);
idrec('extraKeys', [{ ...validRec(1), reference_id: 'auth0|x', birthdate: 'SENTINEL-BIRTHDATE-1971-02-03', outcome: 'not_of_age', threshold: '16plus' }], { osaRaw: { verifications: [{ ...validRec(1), reference_id: 'auth0|x', birthdate: 'SENTINEL-BIRTHDATE-1971-02-03', outcome: 'not_of_age', threshold: '16plus' }], last_attempts: { '16plus': { outcome: 'not_of_age', inquiry_id: 'inqSECRET', template_id: 'itmpl_x', attempted_at: 'n' } } } });
for (const p of ['int', 'ref']) {
  for (const m of ['idTokenThrows', 'idTokenAbsent']) for (const h of ['none', 'e16', 'v18']) add(`idrec.${m}.${h}.${p}`, { api: [m], protocol: PROTO[p], held: HELD[h], scopes: scopesFor('C', 'own') });
}
// ---- /continue
const cont = (id, c) => cases.push({ id: 'k.' + id, kind: 'continue', aud: 'C', protocol: PROTO.int, metadata: META, scopes: scopesFor(SC[c.aud] ? c.aud : 'C', 'own'), held: HELD.none, ...c });
for (const [n, c] of Object.entries({ unknown: { aud: 'https://elsewhere' }, missing: { noRS: true }, empty: { aud: '' } })) cont(`aud.${n}`, { ...c, scopes: scopesFor('C', 'own'), fetch: { body: { vs: [['selfie']] } } });
for (const [n, c] of Object.entries(vmins)) cont(`vmin.${n}`, { aud: 'V', fetch: { body: { vs: [['selfie']] } }, ...c });
for (const [n, m] of Object.entries({ none: {}, empty: { persona_inquiry_id: '' }, number: { persona_inquiry_id: 5 }, null: { persona_inquiry_id: null }, array: { persona_inquiry_id: ['a'] }, badChars: { persona_inquiry_id: '../x?y' }, space: { persona_inquiry_id: 'a b' }, long100: { persona_inquiry_id: 'a'.repeat(100) }, long101: { persona_inquiry_id: 'a'.repeat(101) }, dash: { persona_inquiry_id: 'inq-A_9' }, otherKey: { inquiry_id: 'inq_SYNTH1' }, extraKeys: { persona_inquiry_id: 'inq_SYNTH1', other: 'x' } }))
  cont(`iq.${n}`, { metadata: m, fetch: { body: { vs: [['selfie']] } } });
// the id comes from transaction metadata only: the returning query string is never read
cont('iq.queryIgnored', { query: { 'inquiry-id': 'inq_FORGED', status: 'completed', 'reference-id': 'auth0|SYNTHETICUSER0001', template: 'itmpl_SYNTHETIC16PLUS' }, fetch: { body: { vs: [['selfie']] } } });
cont('iq.queryOnly', { metadata: {}, query: { 'inquiry-id': 'inq_FORGED' }, fetch: { body: { vs: [['selfie']] } } });
cont('iq.queryOnlyNoMetadata', { metadata: undefined, query: { 'inquiry-id': 'inq_FORGED' }, fetch: { body: { vs: [['selfie']] } } });
cont('iq.metadataNull', { metadata: null, fetch: { body: { vs: [['selfie']] } } });
cont('iq.metadataString', { metadata: 'inq_SYNTH1', fetch: { body: { vs: [['selfie']] } } });
cont('iq.metadataMissingQueryValid.V', { aud: 'V', metadata: undefined, query: { 'inquiry-id': 'inq_SYNTH1' }, fetch: { body: { vs: [['selfie']] } } });
for (const [n, f] of Object.entries({ throws: { throws: true }, s500: { status: 500 }, s404: { status: 404 }, s401: { status: 401 }, notOk200: { status: 200, ok: false }, jsonThrows: { jsonThrows: true }, retNull: { ret: null }, retUndef: { ret: undefined }, bodyNull: { body: { raw: null } }, bodyEmpty: { body: { raw: {} } }, bodyStr: { body: { raw: 'x' } }, bodyArr: { body: { raw: [] } }, noData: { body: { raw: { included: [] } } }, dataNoRel: { body: { raw: { data: { attributes: { status: 'completed' } } } } } }))
  for (const a of ['C', 'V']) cont(`fetch.${n}.${a}`, { aud: a, fetch: f });
cont('fetch.noApiKey', { omit: ['apikey'], fetch: { body: { vs: [['selfie']] } } });
// evaluation matrix, both audiences
const T = (a) => (a === 'V' ? 'over_18' : 'over_16');
for (const a of ['C', 'V']) {
  const ev = {
    selfiePass: { vs: [['selfie']] }, selfieAgeFailed: { vs: [['selfie', { age: 'failed' }]] }, selfieAgeMissing: { vs: [['selfie', { age: null }]] }, selfieNotPassed: { vs: [['selfie', { status: 'failed' }]] },
    selfieGlassesFailed: { vs: [['selfie', { glasses: 'failed' }]] }, selfieAgeEmptyStatus: { vs: [['selfie', { age: '' }]] },
    cidTrue: { vs: [['connect']], fields: { [`connect_id_${T(a)}`]: true } }, cidFalse: { vs: [['connect']], fields: { [`connect_id_${T(a)}`]: false } }, cidNull: { vs: [['connect']], fields: { [`connect_id_${T(a)}`]: null } },
    cidStr: { vs: [['connect']], fields: { [`connect_id_${T(a)}`]: 'true' } }, cidOne: { vs: [['connect']], fields: { [`connect_id_${T(a)}`]: 1 } }, cidMissing: { vs: [['connect']] },
    cidNotPassed: { vs: [['connect', { status: 'failed' }]], fields: { [`connect_id_${T(a)}`]: true } }, cidWrongField: { vs: [['connect']], fields: { [`connect_id_${a === 'V' ? 'over_16' : 'over_18'}`]: true } },
    govOnly: { vs: [['gov']] }, govAgePassed: { vs: [['gov', { ageComparison: 'passed' }]] }, govNoCheck: { vs: [['gov', { ageComparison: null }]] }, govAllFailed: { vs: [['gov', { status: 'failed' }], ['gov', { status: 'failed' }]] },
    gov3: { vs: [['gov', { status: 'failed' }], ['gov', { status: 'failed' }], ['gov']] }, govSelfie: { vs: [['gov'], ['selfie']] }, govSelfieFail: { vs: [['gov'], ['selfie', { age: 'failed' }]] },
    selfieCid: { vs: [['selfie'], ['connect']], fields: { [`connect_id_${T(a)}`]: true } }, cidSelfie: { vs: [['connect'], ['selfie']], fields: { [`connect_id_${T(a)}`]: true } },
    selfieCidFalse: { vs: [['selfie'], ['connect']], fields: { [`connect_id_${T(a)}`]: false } }, selfieFailCidTrue: { vs: [['selfie', { age: 'failed' }], ['connect']], fields: { [`connect_id_${T(a)}`]: true } },
    unknownOnly: { vs: [['unk']] }, unknownSelfie: { vs: [['unk'], ['selfie']] }, empty: { vs: [] },
    refOther: { vs: [['selfie']], ref: 'other' }, refOmit: { vs: [['selfie']], ref: 'omit' }, tplOther: { vs: [['selfie']], tpl: 'other' }, tplCross: { vs: [['selfie']], tpl: a === 'V' ? 16 : 18 },
    snakeTop: { vs: [['selfie']], tweak: 'snakeTop' }, kebabFields: { vs: [['selfie'], ['connect']], fields: { [`connect_id_${T(a)}`]: true }, tweak: 'kebabFields' }, extraKey: { vs: [['selfie']], extra: true },
  };
  for (const s of ['pending', 'failed', 'expired', 'created', 'needs_review', 'declined', 'weird']) ev['status_' + s] = { vs: [['selfie']], status: s };
  for (const [n, body] of Object.entries(ev)) cont(`eval.${n}.${a}`, { aud: a, fetch: { body } });
}
// held x result cross products (stale event.user, no duplicate write, row-8, clearing)
const results = { selfieC: ['C', { vs: [['selfie']] }], cidC: ['C', { vs: [['connect']], fields: { connect_id_over_16: true } }], selfieV: ['V', { vs: [['selfie']] }], cidV: ['V', { vs: [['connect']], fields: { connect_id_over_18: true } }], failC: ['C', { vs: [['selfie', { age: 'failed' }]] }], failV: ['V', { vs: [['connect']], fields: { connect_id_over_18: false } }], incC: ['C', { vs: [['gov']] }] };
for (const [rn, [a, body]] of Object.entries(results)) for (const [h, held] of Object.entries({ ...HELD, attBoth: { v: [], att: { '16plus': 'not_of_age', '18plus': 'inconclusive' } }, attMet: { v: ['16plus_estimated'], att: { '16plus': 'inconclusive', '18plus': 'not_of_age' } } }))
  cont(`cross.${rn}.${h}`, { aud: a, held, fetch: { body } });
for (const [rn, [a, body]] of Object.entries({ selfieV: results.selfieV, cidV: results.cidV })) for (const v of ['v18', 'e18', 'v16', 'e16']) cont(`row8.${rn}.vmin${v}`, { aud: a, vmin: { v18: '18plus_verified', e18: '18plus_estimated', v16: '16plus_verified', e16: '16plus_estimated' }[v], fetch: { body } });
for (const p of ['ref', 'und']) cont(`protocol.${p}`, { protocol: PROTO[p], fetch: { body: { vs: [['selfie']] } } });
for (const m of ['removeTargetThrows', 'removeTargetAbsent', 'removeScopeThrows', 'setMetaThrows', 'setClaimThrows']) for (const r of ['selfieC', 'failC']) cont(`api.${m}.${r}`, { api: [m], fetch: { body: results[r][1] } });
cont('api.bothRemovalFail.fetch500', { api: ['removeTargetThrows', 'removeScopeThrows'], fetch: { status: 500 } });
cont('api.bothRemovalFail.fail', { api: ['removeTargetThrows', 'removeScopeThrows'], fetch: { body: results.failC[1] } });
cont('scopes.none', { scopes: [], fetch: { body: { vs: [['selfie']] } } });
cont('scopes.undefined', { scopes: undefined, fetch: { body: { vs: [['selfie']] } } });
cont('scopes.foreign', { scopes: [...SC.C.g, SC.V.g[0]], fetch: { body: results.failC[1] } });
// ---- /continue failure exits must behave the same when the level is ALREADY held (withholding is unconditional there)
for (const h of ['e16', 'v18']) {
  for (const [n, c] of Object.entries({ badId: { metadata: {} }, fetch500: { fetch: { status: 500 } }, fetchThrows: { fetch: { throws: true } }, bodyNull: { fetch: { body: { raw: null } } }, govOnly: { fetch: { body: { vs: [['gov']] } } }, selfieFail: { fetch: { body: { vs: [['selfie', { age: 'failed' }]] } } } }))
    for (const a of ['C', 'V']) cont(`held.${n}.${h}.${a}`, { aud: a, held: HELD[h], fetch: { body: { vs: [['selfie']] } }, ...c });
  for (const [n, c] of Object.entries({ garbage: { vmin: 'bogus' }, missing: { omit: ['vmin'] } })) cont(`held.vmin.${n}.${h}`, { aud: 'V', held: HELD[h], fetch: { body: { vs: [['selfie']] } }, ...c });
}
// ---- /continue with missing inputs the evaluator checks
for (const a of ['C', 'V']) {
  cont(`omit.secret.${a}`, { aud: a, omit: [a === 'V' ? 'secret18' : 'secret16'], fetch: { body: { vs: [['selfie']] } } });
  cont(`omit.user_id.${a}`, { aud: a, omit: ['user_id'], fetch: { body: { vs: [['selfie']] } } });
  cont(`userEmpty.${a}`, { aud: a, userId: '', fetch: { body: { vs: [['selfie']] } } });
}
// ---- privacy: sentinels everywhere, in pass and fail, plus a sentinel in the thrown fetch error
for (const m of ['idTokenThrows', 'idTokenAbsent']) for (const r of ['selfieC', 'failC']) cont(`api.${m}.${r}`, { api: [m], held: HELD.e16, fetch: { body: results[r][1] } });
cont('idrec.refuse.held', { held: HELD.v18, metadata: {}, fetch: { body: { vs: [['selfie']] } } });
cont('privacy.pass', { fetch: { body: { vs: [['selfie'], ['gov']], extra: true } } });
cont('privacy.fail', { fetch: { body: { vs: [['selfie', { age: 'failed' }]], extra: true } } });
cont('privacy.gov', { fetch: { body: { vs: [['gov']], extra: true } } });
cont('privacy.cid', { fetch: { body: { vs: [['connect']], fields: { connect_id_over_16: true }, extra: true } } });
cont('privacy.netError', { fetch: { throws: true } });
cont('privacy.jsonError', { fetch: { jsonThrows: true } });
cont('privacy.vault', { aud: 'V', fetch: { body: { vs: [['selfie'], ['gov']], extra: true } } });

module.exports = { cases };
