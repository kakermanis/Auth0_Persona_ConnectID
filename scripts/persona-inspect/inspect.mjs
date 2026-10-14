#!/usr/bin/env node
/**
 * Read-only Persona inquiry inspector (zero dependencies, Node 18+ global fetch).
 *
 * USAGE (key supplied for ONE command only; never saved to disk or shell history file
 * if you prefix the line with a space in zsh/bash with HISTCONTROL=ignorespace):
 *
 *    PERSONA_API_KEY=persona_sandbox_xxx node scripts/persona-inspect/inspect.mjs list
 *    PERSONA_API_KEY=... node scripts/persona-inspect/inspect.mjs list --template itmpl_xxx --status completed --limit 20
 *    PERSONA_API_KEY=... node scripts/persona-inspect/inspect.mjs inspect inq_xxx
 *    PERSONA_API_KEY=... node scripts/persona-inspect/inspect.mjs shape inq_xxx
 *    PERSONA_API_KEY=... node scripts/persona-inspect/inspect.mjs verifications inq_xxx
 *      (fetches the inquiry for verification ids/types, then GET /verifications/{id} for EACH one
 *       individually - the documented generic retrieve endpoint; type is a response discriminator -
 *       and prints the allowlisted summary plus a values-free key-path/type listing per verification)
 *
 * OFFLINE (no key, no network):
 *    node scripts/persona-inspect/inspect.mjs inspect --fixture scripts/persona-inspect/fixture-inquiry.json
 *    node scripts/persona-inspect/inspect.mjs shape   --fixture scripts/persona-inspect/fixture-inquiry.json
 *    node scripts/persona-inspect/inspect.mjs list    --fixture scripts/persona-inspect/fixture-list.json
 *    node scripts/persona-inspect/inspect.mjs verifications --fixture scripts/persona-inspect/fixture-connectid.json
 *      (in fixture mode each verification is looked up in the fixture's `included` array)
 *
 * Optional env: PERSONA_BASE_URL (default https://api.withpersona.com/api/v1), PERSONA_VERSION
 * (sent as Persona-Version, e.g. 2026-09-29; if unset the API key's configured version applies). Requests are GET only. Key-Inflection: kebab is always sent.
 *
 * Safety: ALLOWLIST output only. Attribute values are never printed except those named
 * below (status, ids, timestamps, check name/status/category/reasons, boolean age-ish
 * fields). Names, DOB, addresses, document numbers, photo/video URLs, emails, phones,
 * and raw responses are never printed or written. The key and request headers are never echoed.
 */
import { readFileSync } from 'node:fs';

// Host per https://docs.withpersona.com/api-reference/inquiries/retrieve-an-inquiry.md (GET https://api.withpersona.com/api/v1/inquiries/{id}).
const BASE = (process.env.PERSONA_BASE_URL || 'https://api.withpersona.com/api/v1').replace(/\/+$/, '');
const AGE_RE = /(age|over|under|threshold|minor|adult|birth|dob)/i; // key-NAME match only
const BIRTH_RE = /birth|dob/i; // birth-ish names: print name+type only, never value

const args = process.argv.slice(2);
const flag = (n) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args.splice(i, 2)[1] : undefined; };
const fixture = flag('fixture');
const fTemplate = flag('template');
const fStatus = flag('status');
const fLimit = Number(flag('limit') ?? 20);
const [cmd, idArg] = args;

const maskId = (s) => (typeof s === 'string' && s.length > 10 ? `${s.slice(0, 8)}...` : s ?? '-');
const maskRef = (s) => (typeof s === 'string' && s ? `${s.slice(0, 6)}...(len ${s.length})` : 'absent');
const typeOf = (v) => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v);
const kebab = (k) => k.replace(/([a-z0-9])([A-Z])/g, '$1-$2').replace(/_/g, '-').toLowerCase();
const normAttrs = (o) => Object.fromEntries(Object.entries(o ?? {}).map(([k, v]) => [kebab(k), v]));
const SAFE_TS = /^(created|updated|started|completed|failed|expired|decisioned|marked-for-review|redacted|submitted)-at$|^expires-at$/;

async function api(path) {
  if (fixture) return JSON.parse(readFileSync(fixture, 'utf8'));
  const key = process.env.PERSONA_API_KEY;
  if (!key) { console.error('Set PERSONA_API_KEY for this command (see usage at top of script).'); process.exit(2); }
  const headers = { Authorization: `Bearer ${key}`, 'Key-Inflection': 'kebab', Accept: 'application/json' };
  if (process.env.PERSONA_VERSION) headers['Persona-Version'] = process.env.PERSONA_VERSION;
  let res;
  try { res = await fetch(BASE + path, { headers }); }
  catch (e) { console.error(`Network error: ${e.code ?? e.name}`); process.exit(1); }
  if (!res.ok) {
    let t = [];
    try { t = ((await res.json()).errors ?? []).map((e) => String(e.title ?? '').slice(0, 120)); } catch {}
    console.error(`HTTP ${res.status} ${res.statusText}${t.length ? ' - ' + t.join('; ') : ''}`);
    process.exit(1);
  }
  return res.json();
}

const relId = (rels, ...names) => {
  for (const n of names) { const d = rels?.[n]?.data; if (d?.id) return `${d.id} (${n})`; }
  return 'NOT PRESENT';
};

async function list() {
  const q = new URLSearchParams({ 'page[size]': String(Math.min(fLimit, 100)) });
  if (fTemplate) q.set('filter[inquiry-template-id]', fTemplate);
  if (fStatus) q.set('filter[status]', fStatus);
  let rows = [], path = `/inquiries?${q}`;
  while (rows.length < fLimit && path) {
    const body = await api(path);
    rows.push(...(body.data ?? []));
    const last = body.data?.at(-1)?.id;
    path = !fixture && last && body.links?.next ? `/inquiries?${q}&page[after]=${last}` : null;
  }
  console.log('inquiry_id | template | status | created | completed | reference-id');
  for (const r of rows.slice(0, fLimit)) {
    const a = normAttrs(r.attributes);
    console.log([r.id, relId(r.relationships, 'inquiry-template', 'template').split(' ')[0], a.status,
      a['created-at'] ?? '-', a['completed-at'] ?? '-', a['reference-id'] ? 'y' : 'n'].join(' | '));
  }
  console.log(`(${rows.slice(0, fLimit).length} shown)`);
}

function ageFields(fields) {
  // fields: { name: {type, value} }. Print name+type; value ONLY if boolean; birth-ish never.
  const out = [];
  for (const [name, f] of Object.entries(fields ?? {})) {
    if (!AGE_RE.test(name)) continue;
    const t = f && typeof f === 'object' && 'type' in f ? f.type : typeOf(f);
    const v = f && typeof f === 'object' && 'value' in f ? f.value : f;
    const show = typeof v === 'boolean' && !BIRTH_RE.test(name) ? ` = ${v}` : ' = (not printed)';
    out.push(`    field ${name}: declared-type=${t}, js-type=${typeOf(v)}${show}`);
  }
  return out;
}

function printVerification(v) {
  const va = normAttrs(v.attributes);
  console.log(`\nverification ${maskId(v.id)}  type=${v.type}  status=${va.status}`);
  console.log(`  attribute NAMES: ${Object.keys(va).join(', ')}`);
  for (const [k, x] of Object.entries(va)) if (SAFE_TS.test(k) && x) console.log(`  ${k}: ${x}`);
  if (!Array.isArray(va.checks)) console.log(`  checks: ${va.checks === undefined ? 'attribute absent' : typeOf(va.checks)}`);
  for (const c of va.checks ?? []) {
    const reasons = (c.reasons ?? []).join('/') || '-';
    let line = `  check ${c.name}: ${c.status} (category=${c.category ?? '-'}, requirement=${c.requirement ?? '-'}, reasons=${reasons})`;
    if (AGE_RE.test(c.name ?? '') || Object.keys(c.metadata ?? {}).some((k) => AGE_RE.test(k))) {
      const md = Object.entries(c.metadata ?? {}).filter(([k]) => AGE_RE.test(k))
        .map(([k, x]) => `${k}:${typeOf(x)}${typeof x === 'boolean' && !BIRTH_RE.test(k) ? '=' + x : ''}`);
      line += ` [AGE-RELATED; metadata keys: ${md.join(', ') || 'none'}]`;
    }
    console.log(line);
  }
  for (const [k, x] of Object.entries(va)) {
    if (k !== 'checks' && AGE_RE.test(k)) {
      console.log(`  age-ish attribute ${k}: type=${typeOf(x)}${typeof x === 'boolean' && !BIRTH_RE.test(k) ? ' = ' + x : ' = (not printed)'}`);
    }
  }
}

async function inspect() {
  if (!idArg && !fixture) { console.error('usage: inspect <inq_id>'); process.exit(2); }
  const body = await api(`/inquiries/${idArg ?? 'fixture'}?include=verifications`);
  const d = body.data, a = normAttrs(d.attributes), rels = d.relationships ?? {};
  console.log(`inquiry:       ${maskId(d.id)}`);
  console.log(`status:        ${a.status}`);
  console.log(`template:      ${relId(rels, 'inquiry-template', 'template')}`);
  console.log(`reference-id:  ${maskRef(a['reference-id'])}`);
  for (const [k, v] of Object.entries(a)) if (SAFE_TS.test(k) && v) console.log(`${k}:`.padEnd(15) + v);
  console.log(`steps:         previous=${a['previous-step-name'] ?? '-'} next=${a['next-step-name'] ?? '-'}`);
  console.log(`relationship verification refs: ${(rels.verifications?.data ?? []).map((x) => x.type).join(', ') || 'none'}`);
  console.log(`inquiry field NAMES: ${Object.keys(a.fields ?? {}).join(', ') || 'none'}`);
  const af = ageFields(a.fields);
  console.log(af.length ? 'age-related inquiry fields:\n' + af.join('\n') : 'age-related inquiry fields: none found');
  const vers = (body.included ?? []).filter((x) => String(x.type).startsWith('verification/'));
  if (!vers.length) console.log('verifications: none included (check include=verifications / relationship above)');
  for (const v of vers) printVerification(v);
  console.log('\nincluded types: ' + [...new Set((body.included ?? []).map((x) => x.type))].join(', '));
}

function shapePaths(root, prefix) {
  const paths = new Set();
  const walk = (v, p) => {
    if (Array.isArray(v)) { paths.add(`${p}[] : array`); v.forEach((x) => walk(x, p + '[]')); }
    else if (v && typeof v === 'object') { paths.add(`${p} : object`); for (const [k, x] of Object.entries(v)) walk(x, `${p}.${k}`); }
    else paths.add(`${p} : ${typeOf(v)}`);
  };
  walk(root, prefix);
  return [...paths].sort();
}

async function verifications() {
  if (!idArg && !fixture) { console.error('usage: verifications <inq_id>'); process.exit(2); }
  const inq = await api(`/inquiries/${idArg ?? 'fixture'}?include=verifications`);
  const refs = inq.data?.relationships?.verifications?.data ?? [];
  console.log(`inquiry ${maskId(inq.data?.id)}: ${refs.length} verification reference(s)`);
  for (const ref of refs) {
    let body;
    if (fixture) {
      const v = (inq.included ?? []).find((x) => x.id === ref.id);
      if (!v) { console.log(`\n(fixture has no included object for ${maskId(ref.id)})`); continue; }
      body = { data: v };
    } else {
      body = await api(`/verifications/${encodeURIComponent(ref.id)}`);
    }
    const v = body.data;
    console.log(`\n=== individual retrieve: ${maskId(ref.id)} (inquiry ref type ${ref.type}) ===`);
    printVerification(v);
    console.log('  key paths (no values):');
    shapePaths(v, '$.data').forEach((x) => console.log('    ' + x));
  }
}

async function shape() {
  if (!idArg && !fixture) { console.error('usage: shape <inq_id>'); process.exit(2); }
  const body = await api(`/inquiries/${idArg ?? 'fixture'}?include=verifications`);
  const paths = new Set();
  const walk = (v, p) => {
    if (Array.isArray(v)) { paths.add(`${p}[] : array`); v.forEach((x) => walk(x, p + '[]')); }
    else if (v && typeof v === 'object') { paths.add(`${p} : object`); for (const [k, x] of Object.entries(v)) walk(x, `${p}.${k}`); }
    else paths.add(`${p} : ${typeOf(v)}`);
  };
  walk(body, '$');
  [...paths].sort().forEach((x) => console.log(x));
}

const cmds = { list, inspect, shape, verifications };
if (!cmds[cmd]) { console.error('usage: list | inspect <inq_id> | shape <inq_id> | verifications <inq_id>   [--fixture file] [--template id] [--status s] [--limit n]'); process.exit(2); }
await cmds[cmd]();
