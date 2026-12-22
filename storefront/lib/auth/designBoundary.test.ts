/**
 * Static boundary check: the website holds no Persona key/template ids,
 * Management API client, or return/continue routes (design note Decision 2).
 *
 * ONE documented, demo-only exception: lib/demoReset/managementClient.ts calls
 * the Auth0 Management API so the "Demo Reset" panel section can clear the
 * logged-in user's own verification metadata (see docs/implementation/slice2a-design-note.md).
 * It is allowlisted by exact path for the Management API rule only.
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

const MANAGEMENT_CLIENT_EXCEPTION = "lib/demoReset/managementClient.ts";

for (const [label, re] of FORBIDDEN) {
  test(`website source contains no ${label}`, () => {
    const hits = files
      .filter((f) => re.test(readFileSync(f, "utf8")))
      .map((f) => path.relative(root, f))
      .filter((rel) => !(label === "Management API call" && rel === MANAGEMENT_CLIENT_EXCEPTION));
    assert.deepEqual(hits, []);
  });
}

test("the Management API is reached from exactly one file, which is the demo-only Demo Reset client", () => {
  const hits = files.filter((f) => /\/api\/v2\b/.test(readFileSync(f, "utf8"))).map((f) => path.relative(root, f));
  assert.deepEqual(hits, [MANAGEMENT_CLIENT_EXCEPTION]);
});

test("the Management client reads credentials from env only and is imported only by the demo-reset route", () => {
  const client = readFileSync(path.join(root, MANAGEMENT_CLIENT_EXCEPTION), "utf8");
  assert.match(client, /process\.env\.AUTH0_MGMT_CLIENT_SECRET/);
  assert.doesNotMatch(client, /NEXT_PUBLIC/);
  assert.doesNotMatch(client, /from\s+["']@\/lib\/auth0["']/);
  const importers = files
    .filter((f) => /from\s+["']@\/lib\/demoReset\/managementClient["']/.test(readFileSync(f, "utf8")))
    .map((f) => path.relative(root, f));
  assert.deepEqual(importers.sort(), ["app/api/demo-reset/route.ts"]);
});

test("no app route directory for a Persona/continue return", () => {
  const dirs = readdirSync(path.join(root, "app"));
  assert.equal(dirs.some((d) => /persona|continue|verification-return/i.test(d)), false);
});

test("only the SDK client definition and lib/auth/session.ts import the Auth0 SDK client", () => {
  const importers = files
    .filter((f) => /from\s+["']@\/lib\/auth0["']|from\s+["']@auth0\/nextjs-auth0\/server["']/.test(readFileSync(f, "utf8")))
    .map((f) => path.relative(root, f));
  assert.deepEqual(importers.sort(), ["lib/auth/session.ts", "lib/auth0.ts"]);
});

test("identity projection and labels modules import no SDK or Next.js", () => {
  for (const name of ["identityProjection.ts", "identityLabels.ts"]) {
    const src = readFileSync(path.join(root, "lib", "auth", name), "utf8");
    assert.doesNotMatch(src, /from\s+["'](next|@auth0|@\/lib\/auth0)/, name);
  }
});

test("the temporary dev token-claims route is gone", () => {
  assert.equal(statSyncExists(path.join(root, "app", "api", "dev")), false);
});

function statSyncExists(p: string): boolean {
  try {
    statSync(p);
    return true;
  } catch {
    return false;
  }
}

test("no gate or guard module imports the Decoded Tokens route or selector, and the tokens route makes no authorization decision", () => {
  const gates = [
    "lib/auth/session.ts",
    "lib/auth/gatedPage.ts",
    "lib/auth/gatedRefresh.ts",
    "proxy.ts",
    "app/community/page.tsx",
    "app/vault/page.tsx",
    "components/GatedAreaPage.tsx",
  ];
  for (const file of gates) {
    const src = readFileSync(path.join(root, file), "utf8");
    assert.doesNotMatch(src, /api\/identity\/tokens|identityProjection/, file);
  }
  const route = readFileSync(path.join(root, "app", "api", "identity", "tokens", "route.ts"), "utf8");
  assert.doesNotMatch(route, /identityProjection|hasLevelClaim|resolveVerification|getAccessToken\(/);
});

test("no gate or guard module reads osa/record or calls the records reader", () => {
  const gates = [
    "lib/auth/gatedPage.ts",
    "lib/auth/gatedRefresh.ts",
    "lib/auth/osaClaims.ts",
    "proxy.ts",
    "app/community/page.tsx",
    "app/vault/page.tsx",
    "components/GatedAreaPage.tsx",
  ];
  for (const file of gates) {
    assert.doesNotMatch(readFileSync(path.join(root, file), "utf8"), /osa\/record|OSA_RECORD_CLAIM|readCachedOsaRecord|osaRecord/, file);
  }
  const session = readFileSync(path.join(root, "lib", "auth", "session.ts"), "utf8");
  const guard = session.slice(session.indexOf("export async function resolveVerification"));
  assert.doesNotMatch(guard.slice(0, guard.indexOf("export class UnauthenticatedError")), /osa\/record|OSA_RECORD_CLAIM|readCachedOsaRecord/);
});

test("no gate, guard or API module imports the identity labels module; no gate or guard calls the records reader", () => {
  const nonDisplay = [
    "lib/auth/session.ts",
    "lib/auth/gatedPage.ts",
    "lib/auth/gatedRefresh.ts",
    "lib/auth/osaClaims.ts",
    "proxy.ts",
    "app/community/page.tsx",
    "app/vault/page.tsx",
    "components/GatedAreaPage.tsx",
    "app/api/identity/route.ts",
    "app/api/identity/tokens/route.ts",
  ];
  for (const file of nonDisplay) {
    assert.doesNotMatch(readFileSync(path.join(root, file), "utf8"), /identityLabels/, file);
  }
});
