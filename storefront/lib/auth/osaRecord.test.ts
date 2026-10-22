/**
 * Unit tests for lib/auth/osaRecord.ts (pure) and the beforeSessionSaved
 * hook wiring in lib/auth0.ts, against docs/slice2a-design-note.md
 * Decisions 1 and 8: session.user holds the SDK default claims plus only a
 * bounded osa/record, preserved when the incoming ID token lacks it.
 */
import { test, mock, before } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  OSA_RECORD_CLAIM,
  sanitizeOsaRecords,
  readOsaRecordFromIdToken,
  applyOsaRecord,
} from "./osaRecord.ts";

const AT = "2026-10-14T00:00:00.000Z";
const rec = (level = "16plus_estimated") => ({ level, method: "selfie", provider: "persona", verified_at: AT });
const NS = "https://claims.kitsunekollective.demo/osa/";

function fakeIdToken(payload: Record<string, unknown>): string {
  const enc = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
  return `${enc({ alg: "none" })}.${enc(payload)}.sig`;
}

test("claim name is the exact namespaced osa/record", () => {
  assert.equal(OSA_RECORD_CLAIM, "https://claims.kitsunekollective.demo/osa/record");
});

test("sanitize: keeps exactly the four keys and drops everything else", () => {
  const out = sanitizeOsaRecords([{ ...rec(), inquiry_id: "inq_1", template_id: "t", verification_types: ["x"], birthdate: "SENTINEL" }]);
  assert.deepEqual(out, [rec()]);
  assert.deepEqual(Object.keys(out![0]).sort(), ["level", "method", "provider", "verified_at"]);
});

test("sanitize: caps at 20 items", () => {
  assert.equal(sanitizeOsaRecords(Array.from({ length: 30 }, () => rec()))!.length, 20);
});

test("sanitize: drops items with a bad level, non-string or oversized fields, or a non-date verified_at", () => {
  const out = sanitizeOsaRecords([
    null, 5, "x", [],
    { ...rec(), level: "bogus" },
    { ...rec(), level: undefined },
    { ...rec(), method: 5 },
    { ...rec(), provider: "p".repeat(101) },
    { ...rec(), verified_at: "not a date" },
    { ...rec(), verified_at: null },
    rec("18plus_verified"),
  ]);
  assert.deepEqual(out, [rec("18plus_verified")]);
});

test("sanitize: null (no usable records) for non-arrays, empty arrays and arrays with nothing valid", () => {
  for (const v of [undefined, null, "x", 5, {}, [], [null], [{ level: "bogus" }]]) {
    assert.equal(sanitizeOsaRecords(v), null);
  }
});

test("read from ID token: returns records from the payload, null when the token is null, malformed or lacks the claim", () => {
  assert.deepEqual(readOsaRecordFromIdToken(fakeIdToken({ [OSA_RECORD_CLAIM]: [rec()] })), [rec()]);
  for (const t of [null, "", "abc", "a.b", "a.%%%.c", fakeIdToken({ sub: "u" }), fakeIdToken({ [OSA_RECORD_CLAIM]: [] })]) {
    assert.equal(readOsaRecordFromIdToken(t), null);
  }
});

const defaultFilter = (claims: Record<string, unknown>) => {
  const keep = ["sub", "name", "email", "picture"];
  return Object.fromEntries(Object.entries(claims).filter(([k]) => keep.includes(k)));
};

test("apply: user holds default claims plus only osa/record from the incoming ID token", () => {
  const user = { sub: "u", email: "e", iss: "i", [NS + "claims"]: { "16plus_estimated": true }, [NS + "last_attempt"]: { threshold: "16plus", outcome: "not_of_age" }, [NS + "acr"]: "x" };
  const out = applyOsaRecord({ user }, fakeIdToken({ [OSA_RECORD_CLAIM]: [rec()] }), defaultFilter);
  assert.deepEqual(out.user, { sub: "u", email: "e", [OSA_RECORD_CLAIM]: [rec()] });
});

test("apply: replaces the previous records when the incoming claim is present", () => {
  const out = applyOsaRecord({ user: { sub: "u", [OSA_RECORD_CLAIM]: [rec("16plus_estimated")] } }, fakeIdToken({ [OSA_RECORD_CLAIM]: [rec("18plus_verified")] }), defaultFilter);
  assert.deepEqual(out.user[OSA_RECORD_CLAIM], [rec("18plus_verified")]);
});

test("apply: preserves the previous records when the incoming ID token is null or lacks the claim, never writes undefined or empty", () => {
  for (const idToken of [null, fakeIdToken({ sub: "u" })]) {
    const out = applyOsaRecord({ user: { sub: "u", [OSA_RECORD_CLAIM]: [rec()] } }, idToken, defaultFilter);
    assert.deepEqual(out.user[OSA_RECORD_CLAIM], [rec()]);
  }
});

test("apply: a preserved previous value is re-sanitised (bounded, four keys)", () => {
  const dirty = Array.from({ length: 25 }, () => ({ ...rec(), inquiry_id: "inq_1" }));
  const out = applyOsaRecord({ user: { sub: "u", [OSA_RECORD_CLAIM]: dirty } }, null, defaultFilter);
  assert.equal(out.user[OSA_RECORD_CLAIM].length, 20);
  assert.deepEqual(Object.keys(out.user[OSA_RECORD_CLAIM][0]).sort(), ["level", "method", "provider", "verified_at"]);
});

test("apply: the claim stays out when there are no records anywhere", () => {
  for (const [user, idToken] of [[{ sub: "u" }, null], [{ sub: "u", [OSA_RECORD_CLAIM]: [] }, null], [{ sub: "u" }, fakeIdToken({ [OSA_RECORD_CLAIM]: [] })]] as const) {
    const out = applyOsaRecord({ user: { ...user } }, idToken, defaultFilter);
    assert.equal(OSA_RECORD_CLAIM in out.user, false);
  }
});

test("apply: other session fields are untouched and the input is not mutated", () => {
  const session = { user: { sub: "u", [OSA_RECORD_CLAIM]: [rec()] }, tokenSet: { accessToken: "a" }, internal: { sid: "s" } };
  const before = JSON.stringify(session);
  const out = applyOsaRecord(session, null, defaultFilter);
  assert.equal(JSON.stringify(session), before);
  assert.deepEqual(out.tokenSet, { accessToken: "a" });
});

test("apply: last_attempt and every other osa claim are never copied, from the ID token or the previous user", () => {
  const out = applyOsaRecord(
    { user: { sub: "u", [NS + "last_attempt"]: { threshold: "16plus", outcome: "not_of_age" } } },
    fakeIdToken({ [OSA_RECORD_CLAIM]: [rec()], [NS + "last_attempt"]: { threshold: "18plus", outcome: "inconclusive" }, [NS + "claims"]: {} }),
    defaultFilter,
  );
  assert.deepEqual(Object.keys(out.user).sort(), ["sub", OSA_RECORD_CLAIM].sort());
});

// ---- hook wiring in lib/auth0.ts (SDK mocked)
let captured: { beforeSessionSaved?: (s: any, t: string | null) => Promise<any> } = {};
before(() => {
  process.env.AUTH0_DOMAIN = "d";
  process.env.AUTH0_CLIENT_ID = "c";
  process.env.AUTH0_CLIENT_SECRET = "s";
  process.env.AUTH0_SECRET = "x".repeat(32);
  process.env.APP_BASE_URL = "http://localhost:3000";
  mock.module("@auth0/nextjs-auth0/server", {
    namedExports: {
      Auth0Client: class {
        constructor(config: typeof captured) {
          captured = config;
        }
      },
      filterDefaultIdTokenClaims: defaultFilter,
    },
  });
});

test("lib/auth0.ts configures a beforeSessionSaved hook that applies the pure module with the SDK default filter", async () => {
  await import("@/lib/auth0");
  assert.equal(typeof captured.beforeSessionSaved, "function");
  const out = await captured.beforeSessionSaved!(
    { user: { sub: "u", iss: "x", [NS + "last_attempt"]: {} }, internal: { sid: "s" } },
    fakeIdToken({ [OSA_RECORD_CLAIM]: [rec()] }),
  );
  assert.deepEqual(out.user, { sub: "u", [OSA_RECORD_CLAIM]: [rec()] });
  assert.deepEqual(out.internal, { sid: "s" });
  const kept = await captured.beforeSessionSaved!({ user: { sub: "u", [OSA_RECORD_CLAIM]: [rec()] } }, null);
  assert.deepEqual(kept.user[OSA_RECORD_CLAIM], [rec()]);
});

test("the hook module stays thin: lib/auth0.ts holds no record logic and osaRecord.ts imports no SDK or Next.js", () => {
  const auth0Src = readFileSync(new URL("../auth0.ts", import.meta.url), "utf8");
  assert.match(auth0Src, /applyOsaRecord/);
  assert.doesNotMatch(auth0Src, /\.slice\(|Buffer|JSON\.parse/);
  const pure = readFileSync(new URL("./osaRecord.ts", import.meta.url), "utf8");
  assert.doesNotMatch(pure, /from\s+["'](next|@auth0|@\/lib\/auth0)/);
});
