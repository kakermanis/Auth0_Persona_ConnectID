/**
 * Static boundary check: the website holds no Persona key/template ids,
 * Management API client, or return/continue routes (design note Decision 2).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..", "..");

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(ts|tsx|js|mjs)$/.test(name) && !/\.test\./.test(name)) out.push(full);
  }
  return out;
}

const files = [...walk(path.join(root, "lib")), ...walk(path.join(root, "app"))];

test("scanned a non-trivial set of source files", () => {
  assert.ok(files.length > 10);
});

const FORBIDDEN: [string, RegExp][] = [
  ["Persona API key", /persona_[a-z]+_[0-9a-f]{8}|PERSONA_API_KEY|Bearer\s+persona/i],
  ["Persona template id", /itmpl_/],
  ["PERSONA_ env name", /PERSONA_/],
  ["Management API call", /\/api\/v2\b/],
  ["return/continue route", /\/continue\b|\/persona\/return|\/verification-return/],
];

for (const [label, re] of FORBIDDEN) {
  test(`website source contains no ${label}`, () => {
    const hits = files.filter((f) => re.test(readFileSync(f, "utf8"))).map((f) => path.relative(root, f));
    assert.deepEqual(hits, []);
  });
}

test("no app route directory for a Persona/continue return", () => {
  const dirs = readdirSync(path.join(root, "app"));
  assert.equal(dirs.some((d) => /persona|continue|verification-return/i.test(d)), false);
});
