// ONE-OFF fixture generator. Runs every case against the FROZEN baseline (never vendored) and writes transcripts.json.
// Regenerating is a deliberate separate act. NEVER regenerate to make a failing comparison pass.
import { createRequire } from 'node:module';
import { writeFileSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const dir = fileURLToPath(new URL('.', import.meta.url));
const baseline = await import(process.env.BASELINE_SRC || '/tmp/av-baseline/src/handler.js');
const { runCase } = require('./harness.js');
const { cases } = require('./cases.js');
const out = [];
for (const c of cases) out.push({ id: c.id, transcript: (await runCase(c, baseline)).transcript });
const casesHash = createHash('sha256').update(readFileSync(dir + 'cases.js')).digest('hex');
writeFileSync(dir + 'transcripts.json', JSON.stringify({ header: { caseCount: cases.length, casesHash, baseline: '/tmp/av-baseline' }, transcripts: out }));
console.log(`recorded ${cases.length} cases`);
