/**
 * Tests for GET /api/identity (cached-only Identity Inspector data).
 */
import { test, mock, before, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";

const NS = "https://claims.kitsunekollective.demo/osa/";
const COMMUNITY = "https://api.kitsunekollective.demo/community-lounge";
const VAULT = "https://api.kitsunekollective.demo/vault";
const env = process.env as Record<string, string | undefined>;
const savedNodeEnv = process.env.NODE_ENV;

type Cached = Map<string, { token: string; expiresAt: number }[]> | null;
let cached: Cached = null;
let readThrows = false;
let getAccessTokenCalls = 0;

function jwt(payload: object): string {
  const enc = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  return `${enc({ alg: "RS256" })}.${enc(payload)}.SIGNATURE`;
}

const GOOD = jwt({
  aud: COMMUNITY,
  scope: "read:community_lounge",
  iat: 1,
  exp: Math.floor(Date.now() / 1000) + 600,
  sub: "auth0|secret-sub",
  email: "a@b.c",
  [`${NS}claims`]: { "16plus_estimated": true },
  [`${NS}verification`]: [{ level: "16plus_estimated", method: "selfie", provider: "persona", verified_at: "2026-10-01", inquiry_id: "inq_s" }],
});

before(() => {
  mock.module("@/lib/auth/session", {
    namedExports: {
      readCachedAudienceTokens: async () => {
        if (readThrows) {
          throw new Error("boom with secret");
        }
        return cached;
      },
      getAccessToken: async () => {
        getAccessTokenCalls += 1;
      },
    },
  });
});

beforeEach(() => {
  cached = new Map([[COMMUNITY, [{ token: GOOD, expiresAt: 9_999_999_999 }]]]);
  readThrows = false;
  getAccessTokenCalls = 0;
  env.VAULT_MIN_LEVEL = "18plus_estimated";
});

afterEach(() => {
  env.NODE_ENV = savedNodeEnv;
});

async function call() {
  const { GET } = await import("@/app/api/identity/route");
  return GET();
}

function assertHeaders(res: Response) {
  assert.equal(res.headers.get("Cache-Control"), "no-store");
  assert.equal(res.headers.get("Vary"), "Cookie");
}

test("401 with empty body and headers when unauthenticated", async () => {
  cached = null;
  const res = await call();
  assert.equal(res.status, 401);
  assert.equal(await res.text(), "");
  assertHeaders(res);
});

test("200 merged shape: identity plus tokens in order; vault not_loaded; no token or identity data in body", async () => {
  const res = await call();
  assert.equal(res.status, 200);
  assertHeaders(res);
  const text = await res.text();
  const body = JSON.parse(text);
  assert.equal(body.audiences, undefined);
  assert.equal(body.identity.source, "community");
  assert.equal(body.identity.osa.claims["16plus_estimated"], true);
  assert.equal(body.identity.scope, undefined);
  assert.equal(body.identity.audience, undefined);
  assert.deepEqual(body.tokens.map((a: { name: string }) => a.name), ["community", "vault"]);
  assert.equal(body.tokens[0].status, "present");
  assert.deepEqual(body.tokens[1], { name: "vault", audience: VAULT, status: "not_loaded" });
  for (const forbidden of ["SIGNATURE", "secret-sub", "a@b.c", "inq_s", "eyJ"]) {
    assert.equal(text.includes(forbidden), false, forbidden);
  }
});

test("never calls getAccessToken (cached-only)", async () => {
  await call();
  assert.equal(getAccessTokenCalls, 0);
});

test("a failing vault gate config still reports vault not_loaded with 200", async () => {
  delete env.VAULT_MIN_LEVEL;
  cached = new Map([[VAULT, [{ token: GOOD, expiresAt: 9_999_999_999 }]]]);
  const res = await call();
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.deepEqual(body.tokens[1], { name: "vault", audience: VAULT, status: "not_loaded" });
});

test("nothing cached => 200 with identity null and both tokens not_loaded", async () => {
  cached = new Map();
  const res = await call();
  assert.equal(res.status, 200);
  assertHeaders(res);
  const body = await res.json();
  assert.equal(body.identity, null);
  assert.deepEqual(body.tokens.map((t: { status: string }) => t.status), ["not_loaded", "not_loaded"]);
});

test("500 generic body with headers on internal failure", async () => {
  readThrows = true;
  const res = await call();
  assert.equal(res.status, 500);
  assertHeaders(res);
  const text = await res.text();
  assert.deepEqual(JSON.parse(text), { error: "unavailable" });
  assert.equal(text.includes("secret"), false);
});

test("works under NODE_ENV=production (no environment branch)", async () => {
  env.NODE_ENV = "production";
  const res = await call();
  assert.equal(res.status, 200);
});
