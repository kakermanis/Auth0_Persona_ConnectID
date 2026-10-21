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
  M3: ['swallow double removal failure by redirecting', "if (failed) console.log('age-verification outcome=scope_removal_failed');", "if (failed) { console.log('age-verification outcome=scope_removal_failed'); api.redirect.sendUserTo('https://inquiry.withpersona.com/verify?reference-id=x'); }"],
  M4: ['skip reference-id check', "if (data.attributes['reference-id'] !== userId) return inconclusive('reference_id_mismatch');", ""],
  M5: ['mint from event.user after a write', "    removeScopes(api, gatedToRemove(threshold, [], !satisfies(computeClaims(osa.verifications), requiredLevel)));\n    setClaims(api, osa, ctx);", "    removeScopes(api, gatedToRemove(threshold, [], !satisfies(computeClaims(osa.verifications), requiredLevel)));\n    setClaims(api, asObject(event.user?.app_metadata?.osa), ctx);"],
  M6: ['redirect on refresh', "|| event.transaction.protocol === REFRESH) {", ") {"],
  M7: ['drop template check', "if (data.relationships['inquiry-template']?.data?.id !== expectedTemplateId) return inconclusive('template_mismatch');", ""],
  M8: ['log the raw body', "const result = evaluateInquiry(body,", "console.log(JSON.stringify(body)); const result = evaluateInquiry(body,"],
  M9: ['read birthdate', "const fields = data.attributes.fields;", "const fields = data.attributes.fields; void fields?.birthdate?.value;"],
  M10: ['treat government-id passed as a level', "  // verification/government-id: NO level yet (Criterion G / OQ8). Everything else: unknown, nothing.\n  return { answer: 'none' };", "  if (verification.type === GOV_ID && passed) return { answer: 'yes', method: 'government_id', assurance: 'verified' };\n  return { answer: 'none' };"],
  M11: ['drop foreign-scope removal', "return unmet ? [...threshold.gatedScopes, ...foreign] : foreign;", "return unmet ? [...threshold.gatedScopes] : [];"],
  M12: ['chain: 18plus_estimated implies 16plus_verified', "[E18]: [E18, E16]", "[E18]: [E18, V16, E16]"],
  M13: ['write setAppMetadata even when nothing changed', "if (update.changed) api.user.setAppMetadata('osa', osa);", "api.user.setAppMetadata('osa', osa);"],
  M14: ['redirect without a mandatory secret', "for (const [k, v] of Object.entries(parts)) if (typeof v !== 'string' || v === '')", "for (const [k, v] of Object.entries(parts)) if (k !== 'inquiry-template-id' && (typeof v !== 'string' || v === ''))"],
  M15: ['undefined name on the first call (swallowed by fail-closed catch)', "const requestedScopes = (event) => {", "const requestedScopes = (event) => { void notDefinedAnywhere;"],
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
