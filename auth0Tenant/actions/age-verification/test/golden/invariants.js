'use strict';
// Independent oracle for invariants I1-I15. Does not import the Action; re-derives closure/requirements from the design note.
const { AUD, RAW_KEY, NET_SENTINEL, SENTINELS } = require('./harness.js');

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

  if (isRefresh && redirects.length) bad('I1', 'redirect on refresh');
  if (!k && redirects.length) bad('I2', 'redirect for unrecognised/missing audience');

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
    if (key === NS + 'claims') {
      const val = unwrap(cl.args[1]);
      const ks = Object.keys(val).sort().join();
      if (ks !== '16plus_estimated,16plus_verified,18plus_estimated,18plus_verified' || Object.values(val).some((b) => typeof b !== 'boolean')) bad('I6', 'osa/claims shape');
    }
  }
  const okLog = /^age-verification inquiry=[A-Za-z0-9_-]{1,100} outcome=(verified|not_of_age|inconclusive)$/;
  for (const l of raw.logs) if (!okLog.test(l.text) && l.text !== 'age-verification outcome=scope_removal_failed') bad('I7', 'log line: ' + l.text.slice(0, 60));
  for (const r of redirects) {
    const u = new URL(r.args[0]);
    if (u.searchParams.get('reference-id') !== event.user.user_id) bad('I8', 'reference-id mismatch');
    if (u.origin + u.pathname !== 'https://inquiry.withpersona.com/verify') bad('I8', 'redirect target');
  }
  if (raw.fetches.length > 1) bad('I9', 'more than one fetch');
  if (!isCont && raw.fetches.length) bad('I9', 'fetch in execute');
  for (const f of raw.fetches) {
    if (!f.url.startsWith('https://api.withpersona.com/api/v1/inquiries/')) bad('I9', 'fetch url');
    for (const [h, val] of Object.entries(f.headers)) if (h === 'Authorization' ? val !== '<REDACTED>' : String(val).includes(RAW_KEY)) bad('I9', 'header ' + h);
  }
  const keysOf = (x, out = []) => { if (x && typeof x === 'object') for (const [kk, vv] of Object.entries(x)) { out.push(kk); keysOf(vv, out); } return out; };
  const flat = JSON.stringify(writes);
  for (const kk of keysOf(writes.map((w) => w.args))) if (/birth|dob|^age|estimated.?age|name|address|email/i.test(kk)) bad('I10', 'key ' + kk);
  for (const s of Object.values(SENTINELS)) if (flat.includes(String(s))) bad('I10', 'sentinel in setAppMetadata');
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
  if (raw.calls.some((x) => x.op.startsWith('idToken.'))) bad('I14', 'idToken touched');
  const all = JSON.stringify(raw);
  for (const s of [...Object.values(SENTINELS).map(String), RAW_KEY, NET_SENTINEL]) if (all.includes(s)) bad('I15', 'leak: ' + s.slice(0, 30));
  // I16 (Principle 10): no age/DOB/band/PII/biometric property of the Persona body is ever read.
  for (const r of new Set(reads)) if (/birth|dob|age.?estimat|estimated.?age|name-first|name-last|name_first|name_last|address|email|photo|video|similarity|behavio|document/i.test(r)) bad('I16', 'read ' + r);
  return v;
}

module.exports = { violations };
