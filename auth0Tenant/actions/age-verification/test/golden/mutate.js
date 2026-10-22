'use strict';
// Mutation gate: each patch breaks one design rule in a TEMP COPY of age-verification.js; the golden suite
// (cases + invariants I1-I16) must FAIL for every one. A survivor fails the gate. Run: node test/golden/mutate.js
const { spawnSync } = require('node:child_process');
const { readFileSync, writeFileSync, mkdtempSync, rmSync } = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const src = readFileSync(path.join(__dirname, '../../age-verification.js'), 'utf8');
const M = {
  M1: ['default VAULT_MIN_LEVEL when missing', "return isLevel(level) ? level : null;", "return isLevel(level) ? level : threshold.levelSecret ? '18plus_estimated' : null;"],
  M2: ['on unmet remove only requested own scopes', "return unmet ? [...threshold.gatedScopes, ...foreign] : foreign;", "return unmet ? [...threshold.gatedScopes.filter((s) => requested.includes(s)), ...foreign] : foreign;"],
  M3: ['swallow double removal failure by redirecting', "if (failed) console.log('age-verification outcome=scope_removal_failed');", "if (failed) { console.log('age-verification outcome=scope_removal_failed'); api.redirect.sendUserTo('https://withpersona.com/integrations/auth0-verify', { query: { 'inquiry-id': 'inq_CREATED1', 'auth0-domain': 'tenant.example.auth0.com' } }); }"],
  M4: ['skip reference-id check', "if (data.attributes['reference-id'] !== userId) return inconclusive('reference_id_mismatch');", ""],
  M5: ['mint from event.user after a write', "    removeScopes(api, gatedToRemove(threshold, [], !satisfies(computeClaims(osa.verifications), requiredLevel)));\n    setClaims(api, osa, ctx);", "    removeScopes(api, gatedToRemove(threshold, [], !satisfies(computeClaims(osa.verifications), requiredLevel)));\n    setClaims(api, asObject(event.user?.app_metadata?.osa), ctx);"],
  M6: ['redirect on refresh', "event.transaction.protocol === REFRESH || !api.redirect.canRedirect()", "!api.redirect.canRedirect()"],
  M7: ['drop template check', "if (!templateMatch) return inconclusive('template_mismatch');", ""],
  M8: ['log the raw body', "const result = evaluateInquiry(body,", "console.log(JSON.stringify(body)); const result = evaluateInquiry(body,"],
  M9: ['read birthdate', "const fields = data.attributes.fields;", "const fields = data.attributes.fields; void fields?.birthdate?.value;"],
  M10: ['treat government-id passed as a level', "  // verification/government-id: NO level yet (Criterion G / OQ8). Everything else: unknown, nothing.\n  return { answer: 'none' };", "  if (verification.type === GOV_ID && passed) return { answer: 'yes', method: 'government_id', assurance: 'verified' };\n  return { answer: 'none' };"],
  M11: ['drop foreign-scope removal', "return unmet ? [...threshold.gatedScopes, ...foreign] : foreign;", "return unmet ? [...threshold.gatedScopes] : [];"],
  M12: ['chain: 18plus_estimated implies 16plus_verified', "[E18]: [E18, E16]", "[E18]: [E18, V16, E16]"],
  M13: ['write setAppMetadata even when nothing changed', "if (update.changed) api.user.setAppMetadata('osa', osa);", "api.user.setAppMetadata('osa', osa);"],
  M14: ['create and redirect without a mandatory secret', "[templateId, apiKey, userId, hostname]", "[apiKey, userId, hostname]"],
  M15: ['undefined name on the first call (swallowed by fail-closed catch)', "const requestedScopes = (event) => {", "const requestedScopes = (event) => { void notDefinedAnywhere;"],
  M20: ['set the record claim on the access token', "api.idToken.setCustomClaim(NS + 'record', records);", "api.accessToken.setCustomClaim(NS + 'record', records);"],
  M21: ['add template_id to the record', "const out = {\n    level: r.level,", "const out = {\n    template_id: r.template_id,\n    level: r.level,"],
  M22: ['set the record claim when there are no records', "if (records.length === 0) {\n    return;\n  }", ""],
  M23: ['keep a removed claim minted (osa/amr)', "const out = { [NS + 'claims']: claims };", "const out = { [NS + 'claims']: claims, [NS + 'amr']: [] };"],
  M24: ['record cap raised above 8', "const MAX_RECORDS = 8;", "const MAX_RECORDS = 20;"],
  M25: ['add last_attempt outcome to the record', "const out = {\n    level: r.level,", "const out = {\n    outcome: r.outcome,\n    level: r.level,"],
  M26: ['a seventh key in the record', "const out = {\n    level: r.level,", "const out = {\n    extra: 'x',\n    level: r.level,"],
  M27: ['unguarded inquiry_id', "if (isDisplayInquiryId(r.inquiry_id)) {", "if (true) {"],
  M28: ['verification_types over 5', "types.filter(isDisplayType).slice(0, MAX_TYPES)", "types.filter(isDisplayType)"],
  M29: ['unknown method kept in the record', "|| !METHODS.includes(r.method)", ""],
  M30: ['unknown provider kept in the record', "|| !PROVIDERS.includes(r.provider)", ""],
  M16: ['drop api.transaction.setMetadata', "api.transaction.setMetadata('persona_inquiry_id', inquiryId);", ""],
  M17: ['read the inquiry id from the /continue query string', "event.transaction?.metadata?.persona_inquiry_id", "event.request?.query?.['inquiry-id']"],
  M18: ['remove the create-failure catch', "  } catch (_e) {\n    console.log('age-verification outcome=persona_create_failed');\n    return null;\n  }", "  } catch (e) {\n    throw e;\n  }"],
  M19: ['remove the canRedirect guard', "event.transaction.protocol === REFRESH || !api.redirect.canRedirect()", "event.transaction.protocol === REFRESH"],
};

let survivors = 0;
for (const [id, [what, from, to]] of Object.entries(M)) {
  if (!src.includes(from)) { console.log(`${id} PATCH-NOT-APPLIED (${what})`); survivors++; continue; }
  const dir = mkdtempSync(path.join(os.tmpdir(), 'av-mut-'));
  const file = path.join(dir, 'age-verification.js');
  writeFileSync(file, src.replace(from, to));
  const r = spawnSync(process.execPath, ['--test', path.join(__dirname, 'golden.test.js')], { encoding: 'utf8', env: { ...process.env, GOLDEN_IMPL: file } });
  rmSync(dir, { recursive: true });
  const cases = [...new Set([...r.stdout.matchAll(/^✖ golden (\S+)/gm)].map((m) => m[1]))];
  const inv = [...new Set([...r.stdout.matchAll(/'(I\d+):/g)].map((m) => m[1]))];
  if (r.status === 0) survivors++;
  console.log(`${id} ${r.status === 0 ? 'SURVIVED' : 'killed'}: ${what} | ${cases.length} cases e.g. ${cases[0]} | invariants ${inv.join(',') || '-'}`);
}
console.log(survivors ? `FAIL: ${survivors} mutation(s) survived` : `all ${Object.keys(M).length} mutations killed`);
process.exit(survivors ? 1 : 0);
