'use strict';
// Auth0 Post-Login Action: age-verification step-up (Slice 2a). ONE file: this is the file that is deployed.
// Owns: the Persona inquiry creation and redirect, the app_metadata.osa write, the osa/* access-token claims, gated-scope withholding.
// PRIVACY (Principle 10): never reads/computes/stores/logs an age, DOB or band, and never persists or logs the
// raw Persona response. Logs only "inquiry id + outcome" (or a bare outcome). Every error path fails closed (2026-10-15).

const NS = 'https://claims.kitsunekollective.demo/osa/';
const REFRESH = 'oauth2-refresh-token';
const PERSONA_AUTH0_VERIFY_URL = 'https://withpersona.com/integrations/auth0-verify';
const PERSONA_TIMEOUT_MS = 8000;
const PERSONA_API = 'https://api.withpersona.com/api/v1';
const INQUIRY_ID_RE = /^[A-Za-z0-9_-]{1,100}$/;

// Adding a threshold is config-only: one entry here plus one Action secret. The Vault requirement has NO default:
// it is the VAULT_MIN_LEVEL secret, and a missing or invalid value fails closed (design note Decision 1).
const THRESHOLDS = {
  '16plus': { audience: 'https://api.kitsunekollective.demo/community-lounge', gatedScopes: ['read:community_lounge', 'write:community_lounge'], templateSecret: 'PERSONA_TEMPLATE_ID_16PLUS', requiredLevel: '16plus_estimated' },
  '18plus': { audience: 'https://api.kitsunekollective.demo/vault', gatedScopes: ['access:collectors_vault'], templateSecret: 'PERSONA_TEMPLATE_ID_18PLUS', levelSecret: 'VAULT_MIN_LEVEL' },
};
const ALL_GATED = new Set(Object.values(THRESHOLDS).flatMap((t) => t.gatedScopes));

// ---- levels: two axes (estimated < verified, 16 < 18), NOT a chain; 16plus_verified and 18plus_estimated are incomparable
const E16 = '16plus_estimated', V16 = '16plus_verified', E18 = '18plus_estimated', V18 = '18plus_verified';
const CLOSURE = { [E16]: [E16], [V16]: [V16, E16], [E18]: [E18, E16], [V18]: [V18, V16, E18, E16] };
const OUTCOMES = ['not_of_age', 'inconclusive'];
const MAX_RECORDS = 8;
const MAX_TYPES = 5;
const RECORD_KEYS = ['level', 'provider', 'method', 'template_id', 'inquiry_id', 'verification_types', 'verified_at'];

const isLevel = (v) => typeof v === 'string' && Object.hasOwn(CLOSURE, v);
const asObject = (x) => (x && typeof x === 'object' ? x : {});

// Union of the downward closures of every stored record; all four booleans always present.
function computeClaims(verifications) {
  const claims = { [E16]: false, [V16]: false, [E18]: false, [V18]: false };
  for (const r of Array.isArray(verifications) ? verifications : []) {
    if (r && typeof r === 'object' && isLevel(r.level)) for (const l of CLOSURE[r.level]) claims[l] = true;
  }
  return claims;
}
const satisfies = (claims, level) => isLevel(level) && claims[level] === true;

const pickRecord = (r) => ({
  ...Object.fromEntries(RECORD_KEYS.map((k) => [k, r[k]])),
  verification_types: Array.isArray(r.verification_types) ? r.verification_types.filter((x) => typeof x === 'string') : [],
});

// THE single mint function (just-verified and already-held paths both use it). The access token carries osa/claims
// and osa/last_attempt only (design note Decision 1): no acr/amr/ivm/verification/record.
function mintClaims(osa, ctx) {
  const stored = asObject(osa);
  const claims = computeClaims(stored.verifications);
  const out = { [NS + 'claims']: claims };
  if (!satisfies(claims, ctx.requiredLevel)) {
    const att = asObject(stored.last_attempts)[ctx.thresholdKey];
    if (att && OUTCOMES.includes(att.outcome)) out[NS + 'last_attempt'] = { threshold: ctx.thresholdKey, outcome: att.outcome };
  }
  return out;
}

// ID-token display record (design note Decision 1): at most MAX_RECORDS items of six keys {level, method, provider,
// verification_types, verified_at, inquiry_id}, built from the osa value passed in (the local variable the Action
// wrote, never event.user). Each field is guarded before it is emitted: an item failing the level, method, provider or
// verified_at guard is dropped; a bad verification_types entry is dropped; a bad inquiry_id is omitted. Never a
// template id, attempt, outcome, threshold or anything age-related.
const METHODS = ['selfie', 'connectid', 'government_id'];
const PROVIDERS = ['persona'];
const TYPE_DISPLAY_RE = /^verification\/[a-z0-9-]+$/;
const INQUIRY_DISPLAY_RE = /^inq_[A-Za-z0-9]+$/;
const ISO_DATE_TIME_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;

const isShortString = (v, max) => typeof v === 'string' && v.length <= max;
const isDisplayType = (v) => isShortString(v, 64) && TYPE_DISPLAY_RE.test(v);
const isDisplayInquiryId = (v) => isShortString(v, 64) && INQUIRY_DISPLAY_RE.test(v);
const isDisplayDate = (v) => isShortString(v, 40) && ISO_DATE_TIME_RE.test(v) && !Number.isNaN(Date.parse(v));

function displayRecord(r) {
  if (r === null || typeof r !== 'object' || !isLevel(r.level)) {
    return null;
  }
  if (!isShortString(r.method, 32) || !METHODS.includes(r.method)) {
    return null;
  }
  if (!isShortString(r.provider, 32) || !PROVIDERS.includes(r.provider)) {
    return null;
  }
  if (!isDisplayDate(r.verified_at)) {
    return null;
  }
  const types = Array.isArray(r.verification_types) ? r.verification_types : [];
  const out = {
    level: r.level,
    method: r.method,
    provider: r.provider,
    verification_types: types.filter(isDisplayType).slice(0, MAX_TYPES),
    verified_at: r.verified_at,
  };
  if (isDisplayInquiryId(r.inquiry_id)) {
    out.inquiry_id = r.inquiry_id;
  }
  return out;
}

function buildRecords(osa) {
  const stored = asObject(osa);
  const items = Array.isArray(stored.verifications) ? stored.verifications : [];
  return items.map(displayRecord).filter(Boolean).slice(0, MAX_RECORDS);
}

// Only the claim is lost if the ID-token API is unavailable (it may not exist on a refresh exchange): never throws.
function setRecordClaim(api, osa) {
  const records = buildRecords(osa);
  if (records.length === 0) {
    return;
  }
  try {
    api.idToken.setCustomClaim(NS + 'record', records);
  } catch (_e) {
    console.log('age-verification outcome=id_token_claim_failed');
  }
}

const withParts = (osa) => ({
  ...osa,
  verifications: Array.isArray(osa.verifications) ? osa.verifications.slice() : [],
  last_attempts: { ...asObject(osa.last_attempts) },
});

// Append-only: a level already present is never duplicated and nothing is written.
function addVerification(osa, record) {
  const next = withParts(asObject(osa));
  if (!isLevel(record.level) || next.verifications.some((v) => v && v.level === record.level)) return { osa: next, changed: false };
  next.verifications.push(pickRecord(record));
  // a success clears the attempt of every threshold the new level's closure satisfies (18+ clears 16+ too)
  for (const l of CLOSURE[record.level]) delete next.last_attempts[l.slice(0, 6)];
  return { osa: next, changed: true };
}

// One entry per threshold, overwritten. Holds outcome only: never an age, DOB, PII or raw response.
function addAttempt(osa, thresholdKey, attempt) {
  const next = withParts(asObject(osa));
  if (OUTCOMES.includes(attempt.outcome)) next.last_attempts[thresholdKey] = attempt;
  return next;
}

// ---- Persona evaluation (verbatim from persona-specialist's evaluateInquiry; yes/no signals only)
const AGE_KEYS = new Set(['16plus', '18plus']);
const SELFIE = 'verification/selfie';
const CONNECT_ID = 'verification/digital-id-connect-id';
const GOV_ID = 'verification/government-id';
const SELFIE_AGE_CHECK = 'selfie_age_threshold_comparison';

const inconclusive = (reason) => ({ ok: false, outcome: 'inconclusive', reason });
const isObj = (v) => v !== null && typeof v === 'object';

function checkStatus(verification, name) {
  const checks = verification.attributes?.checks;
  if (!Array.isArray(checks)) return undefined;
  for (const c of checks) {
    if (isObj(c) && c.name === name) return c.status;
  }
  return undefined;
}

// Per-verification yes/no answer: 'yes' | 'no' | 'none'. Each verification stands alone.
function answerFor(verification, threshold, fields) {
  const passed = verification.attributes?.status === 'passed';
  if (verification.type === SELFIE) {
    if (!passed) return { answer: 'none' };
    const s = checkStatus(verification, SELFIE_AGE_CHECK);
    if (s === 'passed') return { answer: 'yes', method: 'selfie', assurance: 'estimated' };
    // PROVISIONAL (unobserved failing run): present, non-passed status = affirmatively negative.
    if (typeof s === 'string' && s !== '') return { answer: 'no' };
    return { answer: 'none' };
  }
  if (verification.type === CONNECT_ID) {
    if (!passed) return { answer: 'none' };
    const v = fields?.[threshold === '16plus' ? 'connect_id_over_16' : 'connect_id_over_18']?.value;
    if (v === true) return { answer: 'yes', method: 'connectid', assurance: 'verified' };
    if (v === false) return { answer: 'no' };
    return { answer: 'none' };
  }
  // verification/government-id: NO level yet (Criterion G / OQ8). Everything else: unknown, nothing.
  return { answer: 'none' };
}

// TEMPORARY debug facts (remove before production): identifiers, booleans and codes only, never a value.
// Statuses and types come from Persona; anything that is not a plain lowercase token is reported as "other".
const codeOf = (v) => (typeof v === 'string' && /^[a-z_/-]{1,60}$/.test(v) ? v : 'other');

function describeVerification(verification, threshold, fields, answer) {
  const base = `type=${codeOf(verification.type)} status=${codeOf(verification.attributes?.status)} answer=${answer}`;
  if (verification.type === SELFIE) {
    const s = checkStatus(verification, SELFIE_AGE_CHECK);
    return `${base} ageCheckPresent=${s !== undefined} ageCheckStatus=${s === undefined ? 'none' : codeOf(s)}`;
  }
  if (verification.type === CONNECT_ID) {
    const field = fields?.[threshold === '16plus' ? 'connect_id_over_16' : 'connect_id_over_18'];
    return `${base} fieldPresent=${field !== undefined} fieldType=${typeof field?.value}`;
  }
  return base;
}

function evaluateInquiry(inquiryBody, { userId, expectedTemplateId, threshold, trace = [] } = {}) {
  if (!AGE_KEYS.has(threshold)) return inconclusive('invalid_threshold');
  if (typeof expectedTemplateId !== 'string' || expectedTemplateId === '') return inconclusive('invalid_template_config');
  if (typeof userId !== 'string' || userId === '') return inconclusive('invalid_user');
  const data = isObj(inquiryBody) ? inquiryBody.data : undefined;
  if (!isObj(data) || !isObj(data.attributes) || !isObj(data.relationships)) return inconclusive('malformed_response');

  const isCompleted = data.attributes.status === 'completed';
  const templateMatch = data.relationships['inquiry-template']?.data?.id === expectedTemplateId;
  trace.push(`inquiry_completed=${isCompleted} template_match=${templateMatch}`);
  if (!isCompleted) return inconclusive('not_completed');
  if (data.attributes['reference-id'] !== userId) return inconclusive('reference_id_mismatch');
  if (!templateMatch) return inconclusive('template_mismatch');

  const refs = data.relationships.verifications?.data;
  const included = inquiryBody.included;
  if (!Array.isArray(refs) || !Array.isArray(included)) return inconclusive('malformed_response');

  const fields = data.attributes.fields;
  const types = [];
  let best; // verified beats estimated
  let anyNo = false;
  for (const ref of refs) {
    const ver = isObj(ref) ? included.find((i) => isObj(i) && i.id === ref.id) : undefined;
    if (!ver) return inconclusive('malformed_response');
    if (typeof ver.type === 'string') types.push(ver.type);
    const r = answerFor(ver, threshold, fields);
    trace.push('verification ' + describeVerification(ver, threshold, fields, r.answer));
    if (r.answer === 'yes' && (!best || (r.assurance === 'verified' && best.assurance !== 'verified'))) best = r;
    else if (r.answer === 'no') anyNo = true;
  }

  if (best) {
    return { ok: true, level: `${threshold}_${best.assurance}`, method: best.method, verificationTypes: types };
  }
  if (anyNo) return { ok: false, outcome: 'not_of_age', reason: 'age_check_negative' };
  return inconclusive('no_affirmative_result');
}

// ---- scopes: ONE withholding rule, used by execute, /continue and both catch paths
const requestedScopes = (event) => {
  const r = event?.transaction?.requested_scopes;
  return Array.isArray(r) ? r.filter((s) => typeof s === 'string') : [];
};

// Gated scopes to remove. Unmet level (or invalid config): every gated scope of the audience, whatever
// requested_scopes holds (it can be empty on a refresh). Always: any requested gated scope of another audience.
// No threshold (unknown audience, or we failed before resolving it): every requested gated scope.
function gatedToRemove(threshold, requested, unmet) {
  const requestedGated = requested.filter((s) => ALL_GATED.has(s));
  if (!threshold) return requestedGated;
  const foreign = requestedGated.filter((s) => !threshold.gatedScopes.includes(s));
  return unmet ? [...threshold.gatedScopes, ...foreign] : foreign;
}

function removeScopes(api, scopes) {
  let failed = false;
  for (const s of scopes) {
    try { api.transaction.removeTargetScope(s); } catch (_e) {
      try { api.accessToken.removeScope(s); } catch (_e2) { failed = true; }
    }
  }
  if (failed) console.log('age-verification outcome=scope_removal_failed');
}

// ---- context
const thresholdFor = (event) => Object.values(THRESHOLDS).find((t) => t.audience === event?.resource_server?.identifier);
const thresholdKeyOf = (t) => Object.keys(THRESHOLDS).find((k) => THRESHOLDS[k] === t);

function requiredLevelFor(threshold, event) {
  const level = threshold.levelSecret ? event.secrets?.[threshold.levelSecret] : threshold.requiredLevel;
  return isLevel(level) ? level : null;
}

function setClaims(api, osa, ctx) {
  const claims = mintClaims(osa, ctx);
  for (const k of Object.keys(claims)) api.accessToken.setCustomClaim(k, claims[k]);
  setRecordClaim(api, osa);
}

const isFilled = (v) => typeof v === 'string' && v !== '';

// Creates the Persona inquiry (back-channel) and returns its id, or null. Every failure is one generic log line:
// no response body, status text or key is logged (fail closed, 2026-10-21). The persona_create_start / _success /
// persona_redirecting lines are TEMPORARY live-test debug output (they print the template id, inquiry id and redirect
// URL): remove them before production.
async function createInquiry(event, threshold) {
  console.log('age-verification outcome=persona_create_start');
  try {
    const templateId = event.secrets?.[threshold.templateSecret];
    const apiKey = event.secrets?.PERSONA_API_KEY;
    const userId = event.user?.user_id;
    const hostname = event.request?.hostname;
    if (![templateId, apiKey, userId, hostname].every(isFilled)) {
      throw new Error('persona_create_input_missing');
    }
    console.log('age-verification outcome=persona_create_start using template: ' + templateId);
    const res = await fetch(`${PERSONA_API}/inquiries`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Key-Inflection': 'kebab', 'Content-Type': 'application/json', Accept: 'application/json' },
      // reference-id: the top-level (deprecated) field with the Auth0 user_id, on purpose (design note Decision 2)
      body: JSON.stringify({ data: { attributes: { 'inquiry-template-id': templateId, 'reference-id': userId } } }),
      signal: AbortSignal.timeout(PERSONA_TIMEOUT_MS),
    });
    if (!res || !res.ok) {
      throw new Error('persona_create_http');
    }
    const body = await res.json();
    const id = body?.data?.id;
    if (typeof id !== 'string' || !INQUIRY_ID_RE.test(id)) {
      throw new Error('persona_create_bad_id');
    }
    console.log('age-verification outcome=persona_create_inquiry_success: ' + id);
    return id;
  } catch (_e) {
    console.log('age-verification outcome=persona_create_failed');
    return null;
  }
}

async function onExecutePostLogin(event, api) {
  let threshold = null;
  let requested = [];
  try {
    requested = requestedScopes(event);
    threshold = thresholdFor(event);
    if (!threshold) {
      removeScopes(api, gatedToRemove(null, requested, true));
      setRecordClaim(api, asObject(event.user?.app_metadata?.osa));
      return;
    }
    const requiredLevel = requiredLevelFor(threshold, event);
    const osa = asObject(event.user?.app_metadata?.osa);
    const held = satisfies(computeClaims(osa.verifications), requiredLevel);
    const wantsGated = threshold.gatedScopes.some((s) => requested.includes(s));
    const ctx = { thresholdKey: thresholdKeyOf(threshold), requiredLevel };
    // A redirect needs a gated scope in the request, an unmet level, and a login that can redirect (never a refresh).
    if (held || !requiredLevel || !wantsGated || event.transaction.protocol === REFRESH || !api.redirect.canRedirect()) {
      removeScopes(api, gatedToRemove(threshold, requested, !held));
      setClaims(api, osa, ctx);
      return;
    }
    const inquiryId = await createInquiry(event, threshold);
    if (!inquiryId) {
      removeScopes(api, gatedToRemove(threshold, requested, true));
      setClaims(api, osa, ctx);
      return;
    }
    console.log('age-verification outcome=persona_redirecting: ' + inquiryId);
    api.transaction.setMetadata('persona_inquiry_id', inquiryId);
    console.log('age-verification outcome=persona_redirecting to: ' + PERSONA_AUTH0_VERIFY_URL + '?inquiry-id=' + inquiryId + '&auth0-domain=' + event.request.hostname);
    api.redirect.sendUserTo(PERSONA_AUTH0_VERIFY_URL, { query: { 'inquiry-id': inquiryId, 'auth0-domain': event.request.hostname } });
  } catch (_e) {
    removeScopes(api, gatedToRemove(threshold, requested, true));
  }
}

// ---- /continue, in small steps. A step that cannot proceed returns null and the caller refuses once.
// The id is the one Action stored before the redirect. The returning query string is browser-controlled: never read.
const readInquiryId = (event) => {
  const id = event.transaction?.metadata?.persona_inquiry_id;
  return typeof id === 'string' && INQUIRY_ID_RE.test(id) ? id : null;
};

async function fetchInquiry(event, inquiryId) {
  const res = await fetch(`${PERSONA_API}/inquiries/${encodeURIComponent(inquiryId)}?include=verifications`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${event.secrets?.PERSONA_API_KEY}`, 'Key-Inflection': 'kebab', Accept: 'application/json' },
  });
  if (!res || !res.ok) throw new Error('persona_http');
  return res.json();
}

const log = (inquiryId, outcome) => console.log(`age-verification inquiry=${inquiryId} outcome=${outcome}`);

async function onContinuePostLogin(event, api) {
  const threshold = thresholdFor(event);
  if (!threshold) { 
    api.access.deny('Unable to determine the verification context.'); 
    return; 
  }
  const requiredLevel = requiredLevelFor(threshold, event);
  const ctx = { thresholdKey: thresholdKeyOf(threshold), requiredLevel };
  let osa = asObject(event.user?.app_metadata?.osa); // local variable: event.user is stale after our own write
  // The one failure exit: withhold every gated scope of this audience, mint what is held, never redirect.
  const refuse = () => { removeScopes(api, gatedToRemove(threshold, [], true)); setClaims(api, osa, ctx); };
  try {
    const inquiryId = requiredLevel ? readInquiryId(event) : null;
    if (!inquiryId) return refuse();
    const templateId = event.secrets?.[threshold.templateSecret];
    let body;
    try { 
      body = await fetchInquiry(event, inquiryId); 
    } catch (_e) { 
      log(inquiryId, 'inconclusive'); return refuse(); 
    } // no write
    const trace = [];
    const result = evaluateInquiry(body, { userId: event.user?.user_id, expectedTemplateId: templateId, threshold: ctx.thresholdKey, trace });
    // TEMPORARY debug (remove before production): why a verification did or did not pass. Codes and booleans only.
    for (const line of trace) {
      console.log(`age-verification DEBUG inquiry=${inquiryId} ${line}`);
    }
    console.log(`age-verification DEBUG inquiry=${inquiryId} threshold=${ctx.thresholdKey} ok=${result?.ok === true} reason=${result?.reason || '-'}`);
    const at = new Date().toISOString();
    if (result?.ok === true) {
      const update = addVerification(osa, { level: result.level, provider: 'persona', method: result.method, template_id: templateId, inquiry_id: inquiryId, verification_types: result.verificationTypes, verified_at: at });
      osa = update.osa;
      if (update.changed) api.user.setAppMetadata('osa', osa);
      log(inquiryId, 'verified');
    } else {
      const outcome = result?.outcome === 'not_of_age' ? 'not_of_age' : 'inconclusive';
      osa = addAttempt(osa, ctx.thresholdKey, { outcome, inquiry_id: inquiryId, template_id: templateId, attempted_at: at });
      api.user.setAppMetadata('osa', osa);
      log(inquiryId, outcome);
    }
    removeScopes(api, gatedToRemove(threshold, [], !satisfies(computeClaims(osa.verifications), requiredLevel)));
    setClaims(api, osa, ctx);
  } catch (_e) {
    removeScopes(api, gatedToRemove(threshold, [], true));
  }
}

module.exports = { onExecutePostLogin, onContinuePostLogin };
