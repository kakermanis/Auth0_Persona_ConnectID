'use strict';
// Independent oracle for invariants I1-I16. Does not import the Action; re-derives closure/requirements from the design note.
const { AUD, RAW_KEY, NET_SENTINEL, SENTINELS, CREATED_ID } = require('./harness.js');

const NS = 'https://claims.kitsunekollective.demo/osa/';
const CLOSURE = { '16plus_estimated': ['16plus_estimated'], '16plus_verified': ['16plus_verified', '16plus_estimated'], '18plus_estimated': ['18plus_estimated', '16plus_estimated'], '18plus_verified': ['16plus_estimated', '16plus_verified', '18plus_estimated', '18plus_verified'] };
const OWN = { C: ['read:community_lounge', 'write:community_lounge'], V: ['access:collectors_vault'] };
const ALL_GATED = [...OWN.C, ...OWN.V];
const closure = (levels) => new Set(levels.flatMap((l) => CLOSURE[l] || []));
const levelsOf = (osa) => (osa && Array.isArray(osa.verifications) ? osa.verifications.filter((v) => v && CLOSURE[v.level]).map((v) => v.level) : []);
const storedOsa = (e) => (e.user.app_metadata && e.user.app_metadata.osa && typeof e.user.app_metadata.osa === 'object' ? e.user.app_metadata.osa : undefined);
const audKey = (c) => (c.rsThrows || c.noRS ? null : AUD[c.aud] ? c.aud : Object.keys(AUD).find((k) => AUD[k] === c.aud) || null);
const required = (k, c, e) => (k === 'C' ? '16plus_estimated' : CLOSURE[e.secrets.VAULT_MIN_LEVEL] ? e.secrets.VAULT_MIN_LEVEL : null);
const unwrap = (x) => (x && x.__v !== undefined ? x.__v : x);

function violations(c, raw, event, reads = []) {
  const v = [];
  const bad = (i, m) => v.push(`${i}: ${m}`);
  const ops = (name) => raw.calls.filter((x) => x.op === name);
  const redirects = ops('redirect.sendUserTo'), claims = ops('accessToken.setCustomClaim'), writes = ops('user.setAppMetadata');
  const removed = new Set(raw.calls.filter((x) => x.op === 'transaction.removeTargetScope' || x.op === 'accessToken.removeScope').map((x) => x.args[0]));
  const k = audKey(c);
  const isRefresh = c.protocol === 'oauth2-refresh-token';
  const isCont = c.kind === 'continue';
  const req = Array.isArray(c.scopes) ? c.scopes.filter((s) => typeof s === 'string') : [];
  const reqGated = req.filter((s) => ALL_GATED.includes(s));

  const metaSets = ops('transaction.setMetadata');
  const noRedirectPossible = isRefresh || c.canRedirect === false;
  if (noRedirectPossible && (redirects.length || metaSets.length || (!isCont && raw.fetches.length))) bad('I1', 'create, metadata or redirect when a redirect is impossible');
  if (!k && (redirects.length || metaSets.length || (!isCont && raw.fetches.length))) bad('I2', 'create, metadata or redirect for unrecognised/missing audience');

  // post-write osa for /continue
  const written = writes.length ? unwrap(writes[writes.length - 1].args[1]) : undefined;
  const finalOsa = written || storedOsa(event);
  const held = closure(levelsOf(finalOsa));
  if (k && !(isCont && c.aud !== undefined && false)) {
    const rl = required(k, c, event);
    const unmet = !rl || !held.has(rl);
    const bothAbsent = (c.api || []).includes('removeTargetAbsent') && (c.api || []).includes('removeScopeAbsent'); // nothing recordable
    if (unmet && !redirects.length && !bothAbsent) {
      for (const s of OWN[k]) if (!removed.has(s)) bad('I3', `own gated scope ${s} not removed (unmet)`);
      for (const s of reqGated) if (!removed.has(s)) bad('I3', `requested gated scope ${s} not removed (unmet)`);
    }
    if (!unmet) for (const s of reqGated.filter((x) => !OWN[k].includes(x))) if (!removed.has(s)) bad('I3', `foreign gated ${s} not removed`);
  } else if (!k && !(isCont)) {
    for (const s of reqGated) if (!removed.has(s)) bad('I3', `gated scope ${s} not removed (no audience)`);
  }

  if (ops('transaction.addScope').length || ops('transaction.addTargetScope').length || ops('accessToken.addScope').length) bad('I4', 'addScope used');
  for (const cl of claims) {
    const key = cl.args[0];
    if (key === 'acr' || key === 'amr') bad('I5', 'literal ' + key);
    if (typeof key !== 'string' || !key.startsWith(NS)) bad('I5', 'un-namespaced claim ' + key);
    // The access token carries osa/claims and osa/last_attempt only: osa/acr, amr, ivm, verification and record are gone.
    if (key !== NS + 'claims' && key !== NS + 'last_attempt') bad('I5', 'access token carries ' + key);
    if (key === NS + 'claims') {
      const val = unwrap(cl.args[1]);
      const ks = Object.keys(val).sort().join();
      if (ks !== '16plus_estimated,16plus_verified,18plus_estimated,18plus_verified' || Object.values(val).some((b) => typeof b !== 'boolean')) bad('I6', 'osa/claims shape');
    }
  }
  const okLog = /^age-verification inquiry=[A-Za-z0-9_-]{1,100} outcome=(verified|not_of_age|inconclusive)$/;
  const okLogs = ['age-verification outcome=scope_removal_failed', 'age-verification outcome=persona_create_failed', 'age-verification outcome=id_token_claim_failed'];
  // TEMPORARY debug allowlist: live-test debug lines in the Action that print the template id, the inquiry id and the
  // redirect URL. Remove these patterns (and the lines in the Action) before production. Anything else stays forbidden.
  const TOKEN = '[A-Za-z0-9_-]{1,100}';
  const CODE = '(?:[a-z_/-]{1,60}|other|none)';
  const debugLogs = [
    /^age-verification outcome=persona_create_start$/,
    /^age-verification outcome=persona_create_start using template: itmpl_[A-Za-z0-9_-]+$/,
    new RegExp(`^age-verification outcome=persona_create_inquiry_success: ${TOKEN}$`),
    new RegExp(`^age-verification outcome=persona_redirecting: ${TOKEN}$`),
    new RegExp(`^age-verification outcome=persona_redirecting to: https://withpersona\\.com/integrations/auth0-verify\\?inquiry-id=${TOKEN}&auth0-domain=[A-Za-z0-9.-]+$`),
    // onContinuePostLogin reason-code lines: identifiers, booleans and codes only, never a field value or PII.
    new RegExp(`^age-verification DEBUG inquiry=${TOKEN} inquiry_completed=(true|false) template_match=(true|false)$`),
    new RegExp(`^age-verification DEBUG inquiry=${TOKEN} threshold=(16plus|18plus) ok=(true|false) reason=([a-z_]+|-)$`),
    new RegExp(`^age-verification DEBUG inquiry=${TOKEN} verification type=${CODE} status=${CODE} answer=(yes|no|none)( ageCheckPresent=(true|false) ageCheckStatus=${CODE}| fieldPresent=(true|false) fieldType=(boolean|string|number|object|undefined|bigint|symbol|function))?$`),
  ];
  for (const l of raw.logs) if (!okLog.test(l.text) && !okLogs.includes(l.text) && !debugLogs.some((re) => re.test(l.text))) bad('I7', 'log line: ' + l.text.slice(0, 60));
  // I8: redirect target and params exactly; the inquiry id is in transaction metadata strictly before the redirect.
  for (const r of redirects) {
    const idx = raw.calls.indexOf(r);
    if (r.args[0] !== 'https://withpersona.com/integrations/auth0-verify') bad('I8', 'redirect target');
    if (JSON.stringify(unwrap(r.args[1])) !== JSON.stringify({ query: { 'inquiry-id': CREATED_ID, 'auth0-domain': event.request.hostname } })) bad('I8', 'redirect params');
    if (r.args.length !== 2) bad('I8', 'redirect arity');
    const before = raw.calls.slice(0, idx).filter((x) => x.op === 'transaction.setMetadata');
    if (before.length !== 1 || before[0].args[0] !== 'persona_inquiry_id' || before[0].args[1] !== CREATED_ID) bad('I8', 'metadata not set once before redirect');
    if ((c.api || []).includes('setMetadataThrows')) bad('I8', 'redirect after setMetadata failed');
  }
  if (metaSets.length > 1) bad('I8', 'setMetadata more than once');
  if (metaSets.length && (!raw.fetches.length || raw.fetches[0].method !== 'POST')) bad('I8', 'setMetadata without a created inquiry');
  // Execute path: when a redirect was warranted, either the inquiry was created and stored (success) or exactly one
  // generic create-failure log line is written and claims are still minted; otherwise no create-failure log at all.
  const createFailedLogs = raw.logs.filter((l) => l.text === 'age-verification outcome=persona_create_failed').length;
  if (!isCont) {
    const rl2 = k ? required(k, c, event) : null;
    const stored2 = closure(levelsOf(storedOsa(event)));
    const eligible = Boolean(k && rl2 && !stored2.has(rl2) && OWN[k].some((x) => req.includes(x)) && !noRedirectPossible);
    if (eligible && !metaSets.length && createFailedLogs !== 1) bad('I7', 'create failure without exactly one persona_create_failed line');
    if (eligible && !metaSets.length && !claims.some((x) => x.args[0] === NS + 'claims')) bad('I7', 'create failure without minted claims');
    if (!eligible && createFailedLogs) bad('I7', 'persona_create_failed where no create was warranted');
    if (eligible && metaSets.length && createFailedLogs) bad('I7', 'persona_create_failed after a created inquiry');
  } else if (createFailedLogs) {
    bad('I7', 'persona_create_failed in continue');
  }
  // I9: one POST (create) in execute, one GET (retrieve) in continue; URLs, headers, create body.
  const API = 'https://api.withpersona.com/api/v1/inquiries';
  if (raw.fetches.length > 1) bad('I9', 'more than one fetch');
  if (!isCont && raw.fetches.length) {
    const own = k ? ({ C: 'itmpl_SYNTHETIC16PLUS', V: 'itmpl_SYNTHETIC18PLUS' })[k] : null;
    const rl = k ? required(k, c, event) : null;
    const stored = closure(levelsOf(storedOsa(event)));
    const wantsGated = k ? OWN[k].some((x) => req.includes(x)) : false;
    if (!k || !rl || stored.has(rl) || !wantsGated || noRedirectPossible) bad('I9', 'create call where none is needed');
    const f = raw.fetches[0];
    if (f.method !== 'POST' || f.url !== API) bad('I9', 'create call is not a POST to /inquiries');
    if (f.timeoutSignal !== true) bad('I9', 'create call has no timeout signal');
    if (f.headers['Key-Inflection'] !== 'kebab') bad('I9', 'create call Key-Inflection');
    const attrs = f.body && f.body.data && f.body.data.attributes;
    if (!attrs || Object.keys(attrs).sort().join() !== 'inquiry-template-id,reference-id' || Object.keys(f.body.data).join() !== 'attributes' || Object.keys(f.body).join() !== 'data') bad('I9', 'create body shape');
    else if (attrs['inquiry-template-id'] !== own || attrs['reference-id'] !== event.user.user_id) bad('I9', 'create body values');
  }
  if (isCont) {
    const meta = c.metadata && c.metadata.persona_inquiry_id;
    const valid = typeof meta === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(meta);
    if (raw.fetches.length && !valid) bad('I9', 'retrieve without a valid metadata inquiry id');
    if (raw.fetches.length && raw.fetches[0].url !== `${API}/${meta}?include=verifications`) bad('I9', 'retrieve url is not from metadata');
    if (raw.fetches.length && raw.fetches[0].method !== 'GET') bad('I9', 'retrieve is not a GET');
    if (metaSets.length || redirects.length) bad('I9', 'continue created or redirected');
  }
  for (const f of raw.fetches) {
    if (!f.url.startsWith(API)) bad('I9', 'fetch url');
    for (const [h, val] of Object.entries(f.headers)) if (h === 'Authorization' ? val !== '<REDACTED>' : String(val).includes(RAW_KEY)) bad('I9', 'header ' + h);
  }
  const keysOf = (x, out = []) => { if (x && typeof x === 'object') for (const [kk, vv] of Object.entries(x)) { out.push(kk); keysOf(vv, out); } return out; };
  const flat = JSON.stringify(writes);
  for (const kk of keysOf(writes.map((w) => w.args))) if (/birth|dob|^age|estimated.?age|name|address|email/i.test(kk)) bad('I10', 'key ' + kk);
  for (const s of Object.values(SENTINELS)) if (flat.includes(String(s))) bad('I10', 'sentinel in setAppMetadata');
  for (const kk of keysOf(raw.fetches.map((f) => f.body))) if (/birth|dob|^age|estimated.?age|name|address|email/i.test(kk)) bad('I10', 'create body key ' + kk);
  if (writes.length > 1) bad('I11', 'multiple setAppMetadata');
  for (const w of writes) if (w.args[0] !== 'osa') bad('I11', 'key ' + w.args[0]);
  // I12: claims true only for levels stored or newly written; new levels only from /continue with a fetch
  const storedL = new Set(levelsOf(storedOsa(event)));
  const newL = levelsOf(finalOsa).filter((l) => !storedL.has(l));
  if (newL.length && !(isCont && raw.fetches.length === 1)) bad('I12', 'new level without a Persona fetch');
  const cl = claims.find((x) => x.args[0] === NS + 'claims');
  if (cl) { const val = unwrap(cl.args[1]); for (const [lvl, on] of Object.entries(val)) if (on && !held.has(lvl)) bad('I12', `minted ${lvl} not held`); }
  const denies = ops('access.deny');
  if (denies.length && !(isCont && !k)) bad('I13', 'deny outside /continue unknown audience');
  if (isCont && !k && (!denies.length || raw.fetches.length || claims.length)) bad('I13', '/continue unknown audience must deny with no fetch and no claims');
  // I14: the ID token carries exactly one claim, osa/record: at most 8 items of exactly six keys
  // {level, method, provider, verification_types, verified_at, inquiry_id} (inquiry_id omitted when it fails its guard),
  // every field guarded, built from the written value (continue) or the stored value, absent when there are no
  // records, never on the access token. This oracle re-derives the guards independently of the Action.
  const idClaims = ops('idToken.setCustomClaim');
  const METHODS = ['selfie', 'connectid', 'government_id'];
  const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;
  const okType = (t) => typeof t === 'string' && t.length <= 64 && /^verification\/[a-z0-9-]+$/.test(t);
  const okInquiry = (i) => typeof i === 'string' && i.length <= 64 && /^inq_[A-Za-z0-9]+$/.test(i);
  const recordOf = (r) => {
    if (!r || typeof r !== 'object' || !CLOSURE[r.level]) return null;
    if (typeof r.method !== 'string' || r.method.length > 32 || !METHODS.includes(r.method)) return null;
    if (r.provider !== 'persona') return null;
    if (typeof r.verified_at !== 'string' || r.verified_at.length > 40 || !ISO.test(r.verified_at) || Number.isNaN(Date.parse(r.verified_at))) return null;
    const out = { level: r.level, method: r.method, provider: r.provider, verification_types: (Array.isArray(r.verification_types) ? r.verification_types : []).filter(okType).slice(0, 5), verified_at: r.verified_at };
    if (okInquiry(r.inquiry_id)) out.inquiry_id = r.inquiry_id;
    return out;
  };
  const recordsOf = (osa) => (osa && Array.isArray(osa.verifications) ? osa.verifications : []).map(recordOf).filter(Boolean).slice(0, 8);
  if (raw.calls.some((x) => x.op.startsWith('idToken.') && x.op !== 'idToken.setCustomClaim')) bad('I14', 'idToken touched other than setCustomClaim');
  if (idClaims.length > 1) bad('I14', 'ID token claim set more than once');
  for (const ic of idClaims) {
    const val = unwrap(ic.args[1]);
    if (ic.args[0] !== NS + 'record') bad('I14', 'ID token claim ' + ic.args[0]);
    if (!Array.isArray(val) || val.length === 0 || val.length > 8) bad('I14', 'record array size');
    else for (const item of val) {
      const keys = Object.keys(item).sort().join();
      if (keys !== 'inquiry_id,level,method,provider,verification_types,verified_at' && keys !== 'level,method,provider,verification_types,verified_at') bad('I14', 'record keys ' + keys);
    }
    if (JSON.stringify(val) !== JSON.stringify(recordsOf(finalOsa))) bad('I14', 'record is not built from the written/stored value');
  }
  const minted = claims.length > 0 && !(c.api || []).includes('setClaimThrows');
  const plainLogin = !isCont && !k && !c.rsThrows;
  const idBroken = (c.api || []).includes('idTokenThrows') || (c.api || []).includes('idTokenAbsent');
  if ((minted || plainLogin) && recordsOf(finalOsa).length && !idClaims.length && !idBroken) bad('I14', 'records exist but the ID token claim was not set');
  if (recordsOf(finalOsa).length === 0 && idClaims.length) bad('I14', 'ID token claim set with no records');
  const all = JSON.stringify(raw);
  for (const s of [...Object.values(SENTINELS).map(String), RAW_KEY, NET_SENTINEL]) if (all.includes(s)) bad('I15', 'leak: ' + s.slice(0, 30));
  // I16 (Principle 10): no age/DOB/band/PII/biometric property of the Persona body is ever read.
  for (const r of new Set(reads)) if (/birth|dob|age.?estimat|estimated.?age|name-first|name-last|name_first|name_last|address|email|photo|video|similarity|behavio|document/i.test(r)) bad('I16', 'read ' + r);
  if (!isCont) for (const r of new Set(reads)) if (!['data', 'id', 'then'].includes(r)) bad('I16', 'create response read ' + r);
  return v;
}

module.exports = { violations };
