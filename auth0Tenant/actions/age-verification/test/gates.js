'use strict';
// npm test: runs the gates in order (lint SKIPPED, load smoke, tests, mutations) and stops at the first failure. A missing tool reports SKIPPED, never pass.
const { spawnSync } = require('node:child_process');
const { readdirSync, readFileSync } = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const root = path.join(__dirname, '..');
const ACTION = path.join(root, 'age-verification.js');
const fail = (m) => { console.error('FAIL: ' + m); process.exit(1); };

// 1. Lint: no linter is installed (user decision 2026-10-15). SKIPPED is not a pass.
console.log('1/4 lint: SKIPPED (no linter installed) -- this is NOT a pass');

// 2. Load/ReferenceError smoke (not a lint): load the file the way Auth0 does, in a fresh context with only
//    Auth0's globals, then call both handlers once. A module-load or first-call ReferenceError fails here.
{
  const src = readFileSync(ACTION, 'utf8');
  if (/^\s*(import|export)\s/m.test(src)) fail('ESM syntax in age-verification.js');
  if (/require\(\s*['"]\./.test(src)) fail('age-verification.js requires a local file (it must be one file)');
  const logs = [];
  const sandbox = {
    module: { exports: {} }, console: { log: (...a) => logs.push(a), error: () => {} }, JSON, Math, Date,
    Promise, Object, Array, String, Set, Map, Error, encodeURIComponent, RegExp, Number, Boolean, Symbol, Proxy, Reflect, AbortSignal,
    fetch: async () => { throw new Error('offline'); },
  };
  sandbox.exports = sandbox.module.exports;
  try { vm.runInNewContext(src, sandbox, { filename: 'age-verification.js' }); } catch (e) { fail('load: ' + e.message); }
  const h = sandbox.module.exports;
  for (const name of ['onExecutePostLogin', 'onContinuePostLogin']) if (typeof h[name] !== 'function') fail(name + ' is not exported');
  const noop = () => {};
  const api = { access: { deny: noop }, redirect: { sendUserTo: noop, canRedirect: () => true }, transaction: { setMetadata: noop, removeTargetScope: noop }, accessToken: { setCustomClaim: noop, removeScope: noop }, idToken: { setCustomClaim: noop }, user: { setAppMetadata: noop } };
  const ev = (rs) => ({ user: { user_id: 'u', app_metadata: {} }, request: { hostname: 'h' }, transaction: { requested_scopes: ['read:community_lounge'], protocol: 'oidc-basic-profile', state: 's', metadata: { persona_inquiry_id: 'inq_1' } }, secrets: { PERSONA_TEMPLATE_ID_16PLUS: 't', PERSONA_API_KEY: 'k' }, ...(rs && { resource_server: { identifier: rs } }) });
  const aud = 'https://api.kitsunekollective.demo/community-lounge';
  const refs = [];
  const guard = (p) => p.catch((e) => { if (e instanceof sandbox.ReferenceError || e.name === 'ReferenceError') refs.push(e.message); });
  Promise.all([h.onExecutePostLogin(ev(aud), api), h.onContinuePostLogin(ev(aud), api)].map(guard)).then(() => {
    if (refs.length) fail('ReferenceError at first call: ' + refs[0]);
    console.log('2/4 load/ReferenceError smoke: ok (loaded in a fresh vm context, both handlers called once; not a lint)');
    // 3. Full node:test suite with the zero-test guard: node --test exits 0 on an empty glob, so count ourselves.
    const files = readdirSync(__dirname).filter((f) => f.endsWith('.test.js')).map((f) => path.join(__dirname, f));
    const goldenDir = path.join(__dirname, 'golden');
    files.push(...readdirSync(goldenDir).filter((f) => f.endsWith('.test.js')).map((f) => path.join(goldenDir, f)));
    if (files.length === 0) fail('no test files found (a missing glob must fail)');
    // One node process per file: each must contain real tests (an empty file or describe-only file reports 0 leaf
    // tests and FAILS). `node --test` itself exits 0 on an empty glob, which is why this guard exists.
    let total = 0, pass = 0, skipped = 0, bad = 0;
    for (const f of files) {
      const r = spawnSync(process.execPath, ['--test', '--test-reporter=tap', f], { encoding: 'utf8' });
      const n = (re) => Number((re.exec(r.stdout) || [])[1] || 0);
      const lines = r.stdout.split('\n');
      let leaf = 0;
      lines.forEach((l, i) => {
        if (!/^\s*(not )?ok \d+ - /.test(l) || /# (SKIP|TODO)/.test(l) || l.includes(path.basename(f))) return;
        for (let j = i + 1; j < lines.length && !/^\s*(not )?ok \d+ - /.test(lines[j]); j++) {
          const m = /^\s*type: '(\w+)'/.exec(lines[j]);
          if (m) { if (m[1] === 'test') leaf++; return; }
        }
      });
      if (leaf === 0) fail(`${path.basename(f)} contains no tests (zero-test guard)`);
      total += n(/^# tests (\d+)/m); pass += n(/^# pass (\d+)/m); skipped += n(/^# skipped (\d+)/m);
      if (r.status !== 0) { bad++; process.stdout.write(r.stdout.split('\n').filter((l) => /^\s*not ok/.test(l)).join('\n') + '\n'); }
      console.log(`   ${path.basename(f)}: ${n(/^# tests (\d+)/m)} tests`);
    }
    console.log(`3/4 node:test: ${total} tests (node's own '# tests' count, summed), ${pass} pass, ${skipped} skipped`);
    if (bad) process.exit(1);
    // 4. Mutation gate: every patched copy must be killed by the golden suite; a survivor fails.
    const m = spawnSync(process.execPath, [path.join(__dirname, 'golden/mutate.js')], { encoding: 'utf8' });
    const last = m.stdout.trim().split('\n').pop();
    console.log('4/4 mutations: ' + last);
    process.exit(m.status === 0 ? 0 : 1);

  });
}
