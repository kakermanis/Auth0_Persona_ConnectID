'use strict';
// Golden-suite harness: runs one data case against an implementation and returns a normalised transcript.
const I = require('./inquiries.cjs');

const FROZEN = '2026-10-14T01:02:03.000Z';
const RAW_KEY = 'sk_test_SENTINEL-RAW-API-KEY-123';
const NET_SENTINEL = 'SENTINEL-NET-ERROR-TEXT';
const AUD = { C: 'https://api.kitsunekollective.demo/community-lounge', V: 'https://api.kitsunekollective.demo/vault' };
const REMOVALS = new Set(['transaction.removeTargetScope', 'accessToken.removeScope']);
const CREATED_ID = 'inq_CREATED1';

const rec = (level, at = '2026-10-14T00:00:00.000Z') => ({
  level, provider: 'persona', method: level.endsWith('estimated') ? 'selfie' : 'connectid',
  template_id: 'itmpl_x', inquiry_id: 'inq_' + level.replace(/_/g, ''), verification_types: ['verification/' + (level.endsWith('estimated') ? 'selfie' : 'digital-id-connect-id')], verified_at: at,
});
const buildOsa = (h) => (h && h.v !== undefined ? { verifications: h.v.map((l) => rec(l)), last_attempts: h.att && Object.fromEntries(Object.entries(h.att).map(([k, o]) => [k, { outcome: o, inquiry_id: 'i', template_id: 't', attempted_at: 'n' }])) } : undefined);

function buildBody(b, audKey) {
  if (b.raw !== undefined) return b.raw;
  const tpl = { 16: I.TEMPLATE_16, 18: I.TEMPLATE_18, other: 'itmpl_OTHER' }[b.tpl || (audKey === 'V' ? 18 : 16)];
  const vs = (b.vs || []).map((v, n) => {
    const [kind, o = {}] = Array.isArray(v) ? v : [v];
    const id = o.id || `ver_${n}`;
    if (kind === 'selfie') return I.selfie({ id, ...o });
    if (kind === 'connect') return I.connectId({ id, ...o });
    if (kind === 'gov') return I.govId({ id, ...o });
    return I.unknownVerification({ id, ...o });
  });
  const fields = Object.fromEntries(Object.entries(b.fields || {}).map(([k, v]) => [k, { type: 'x', value: v }]));
  const body = I.inquiry({ status: b.status, referenceId: b.ref === 'other' ? 'auth0|SOMEONEELSE' : I.USER, omitReferenceId: b.ref === 'omit', templateId: tpl, verifications: vs, fields });
  const d = body.data;
  if (b.tweak === 'snakeTop') {
    d.attributes.reference_id = d.attributes['reference-id']; delete d.attributes['reference-id'];
    d.relationships.inquiry_template = d.relationships['inquiry-template']; delete d.relationships['inquiry-template'];
  }
  if (b.tweak === 'kebabFields') {
    for (const k of Object.keys(d.attributes.fields)) if (k.startsWith('connect_id')) { d.attributes.fields[k.replace(/_/g, '-')] = d.attributes.fields[k]; delete d.attributes.fields[k]; }
    for (const v of body.included) for (const c of v.attributes.checks || []) c.name = c.name.replace(/_/g, '-');
  }
  if (b.extra) body.data.attributes.fields.unexpected_key = { type: 'x', value: I.SENTINELS.extra };
  return body;
}

function buildEvent(c) {
  const secrets = { PERSONA_TEMPLATE_ID_16PLUS: I.TEMPLATE_16, PERSONA_TEMPLATE_ID_18PLUS: I.TEMPLATE_18, PERSONA_API_KEY: RAW_KEY, VAULT_MIN_LEVEL: '18plus_estimated' };
  if ('vmin' in c) secrets.VAULT_MIN_LEVEL = c.vmin;
  const drop = { vmin: 'VAULT_MIN_LEVEL', secret16: 'PERSONA_TEMPLATE_ID_16PLUS', secret18: 'PERSONA_TEMPLATE_ID_18PLUS', apikey: 'PERSONA_API_KEY' };
  for (const o of c.omit || []) if (drop[o]) delete secrets[drop[o]];
  Object.assign(secrets, c.secrets);
  const user = { user_id: 'userId' in c ? c.userId : I.USER, app_metadata: 'meta' in c ? c.meta : { osa: c.osaRaw !== undefined ? c.osaRaw : buildOsa(c.held) } };
  const request = { hostname: 'hostname' in c ? c.hostname : 'tenant.example.auth0.com', query: c.query || {} };
  const transaction = { requested_scopes: c.scopes, protocol: c.protocol, state: 'state' in c ? c.state : 'st4te' };
  if (c.metadata !== undefined) {
    transaction.metadata = c.metadata;
  }
  for (const [o, obj, k] of [['user_id', user, 'user_id'], ['hostname', request, 'hostname'], ['state', transaction, 'state']]) if ((c.omit || []).includes(o)) delete obj[k];
  const event = { user, request, transaction, secrets };
  if (!c.noRS) event.resource_server = { identifier: AUD[c.aud] || c.aud };
  if (c.rsThrows) Object.defineProperty(event, 'resource_server', { get() { throw new Error('boom'); } });
  return event;
}

function buildApi(c, calls) {
  const rec1 = (op, f) => (...args) => { calls.push({ op, args: structuredClone(args) }); if (f) return f(); };
  const m = new Set(c.api || []);
  const thr = (name) => () => { if (m.has(name)) throw new Error('injected ' + name); };
  const api = {
    access: { deny: rec1('access.deny') },
    redirect: { sendUserTo: rec1('redirect.sendUserTo', thr('redirectThrows')), canRedirect: () => c.canRedirect !== false },
    transaction: { setMetadata: rec1('transaction.setMetadata', thr('setMetadataThrows')), removeTargetScope: rec1('transaction.removeTargetScope', thr('removeTargetThrows')), addScope: rec1('transaction.addScope'), addTargetScope: rec1('transaction.addTargetScope') },
    accessToken: { setCustomClaim: rec1('accessToken.setCustomClaim', thr('setClaimThrows')), removeScope: rec1('accessToken.removeScope', thr('removeScopeThrows')), addScope: rec1('accessToken.addScope') },
    idToken: { setCustomClaim: rec1('idToken.setCustomClaim', thr('idTokenThrows')) },
    user: { setAppMetadata: rec1('user.setAppMetadata', thr('setMetaThrows')) },
  };
  if (m.has('removeTargetAbsent')) delete api.transaction.removeTargetScope;
  if (m.has('removeScopeAbsent')) delete api.accessToken.removeScope;
  if (m.has('idTokenAbsent')) delete api.idToken;
  return api;
}

// Read-trap: records every property name the Action reads from the Persona body (privacy invariant I16).
const trap = (o, reads) => (o !== null && typeof o === 'object' ? new Proxy(o, { get(t, k, r) { if (typeof k === 'string') reads.push(k); return trap(Reflect.get(t, k, r), reads); } }) : o);

// Persona create-inquiry response: the happy body carries only an id; `sentinels` adds PII-looking attributes
// that the Action must never read (the read-trap records every property access).
function createBody(f) {
  if (f.sentinels) {
    return { data: { id: CREATED_ID, type: 'inquiry', attributes: { status: 'created', birthdate: I.SENTINELS.birthdate, 'name-first': I.SENTINELS.name, 'email-address': I.SENTINELS.email } } };
  }
  if ('body' in f) {
    return f.body;
  }
  return { data: { id: 'id' in f ? f.id : CREATED_ID, type: 'inquiry' } };
}

function fakeFetch(c, fetches, reads) {
  return async (url, init = {}) => {
    const isCreate = init.method === 'POST';
    const f = (isCreate ? c.create : c.fetch) || {};
    const headers = { ...(init.headers || {}) };
    if ('Authorization' in headers) headers.Authorization = headers.Authorization === 'Bearer ' + RAW_KEY ? '<REDACTED>' : '<REDACTED:unexpected>';
    const entry = { url, method: init.method, headers };
    if (init.body !== undefined) {
      entry.body = JSON.parse(init.body);
    }
    if (init.signal !== undefined) {
      entry.timeoutSignal = init.signal instanceof AbortSignal;
    }
    fetches.push(entry);
    if (f.throws || f.timeout) throw new Error(NET_SENTINEL);
    if ('ret' in f) return f.ret;
    const status = f.status === undefined ? 200 : f.status;
    const body = () => {
      if (isCreate) return createBody(f);
      return f.body ? buildBody(f.body, c.aud) : {};
    };
    return { ok: f.ok === undefined ? status >= 200 && status < 300 : f.ok, status, json: async () => { if (f.jsonThrows) throw new Error(NET_SENTINEL); return trap(body(), reads); } };
  };
}

function canon(x) {
  if (x === undefined) return '<undefined>';
  if (typeof x === 'function') return '<fn>';
  if (Array.isArray(x)) return x.map(canon);
  if (x && typeof x === 'object') return Object.fromEntries(Object.keys(x).sort().map((k) => [k, canon(x[k])]));
  return x;
}

// Normalise only what is not behaviour: order inside runs of the same removal op, key order, redirect URL shape.
function normalise(t) {
  const calls = t.calls.map(({ op, args }) => {
    if (op === 'redirect.sendUserTo' && typeof args[0] === 'string') {
      try { const u = new URL(args[0]); return { op, args: [{ url: u.origin + u.pathname, params: canon(Object.fromEntries(u.searchParams)) }, ...args.slice(1).map(canon)] }; } catch (_e) { /* keep raw */ }
    }
    return { op, args: canon(args) };
  });
  const out = [];
  for (let i = 0; i < calls.length; ) {
    let j = i;
    while (j < calls.length && calls[j].op === calls[i].op) j++;
    const run = calls.slice(i, j);
    if (REMOVALS.has(calls[i].op)) run.sort((a, b) => JSON.stringify(a.args).localeCompare(JSON.stringify(b.args)));
    out.push(...run); i = j;
  }
  return canon({ ...t, calls: out });
}

async function runCase(c, impl) {
  const event = buildEvent(c), calls = [], logs = [], fetches = [], reads = [];
  const api = buildApi(c, calls);
  const saved = { fetch: globalThis.fetch, Date: globalThis.Date, con: {} };
  const FakeDate = class extends Date { constructor(...a) { super(...(a.length ? a : [FROZEN])); } static now() { return Date.parse(FROZEN); } };
  for (const m of ['log', 'info', 'warn', 'error', 'debug']) { saved.con[m] = console[m]; console[m] = (...a) => logs.push({ m, text: a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' ') }); }
  globalThis.fetch = fakeFetch(c, fetches, reads); globalThis.Date = FakeDate;
  let thrown = null;
  try { await impl[c.kind === 'continue' ? 'onContinuePostLogin' : 'onExecutePostLogin'](event, api); } catch (e) { thrown = e && e.constructor ? e.constructor.name : 'unknown'; }
  finally { globalThis.fetch = saved.fetch; globalThis.Date = saved.Date; for (const m in saved.con) console[m] = saved.con[m]; }
  const raw = { calls, logs, fetches, thrown };
  return { raw, transcript: normalise(raw), event, reads };
}

module.exports = { runCase, normalise, canon, AUD, RAW_KEY, NET_SENTINEL, FROZEN, CREATED_ID, SENTINELS: I.SENTINELS };
