/**
 * Tests for GET /api/identity/tokens (Decoded Tokens, the documented
 * exception to the projection allowlist; docs/implementation/slice2a-design-note.md
 * Decision 8). Mocks the SDK client so the real cached reader runs, which
 * lets the tests prove refresh and id tokens are never returned.
 */
import { test, mock, before, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";

const COMMUNITY = "https://api.kitsunekollective.demo/community-lounge";
const VAULT = "https://api.kitsunekollective.demo/vault";
const env = process.env as Record<string, string | undefined>;
const savedNodeEnv = process.env.NODE_ENV;
const NOW = Math.floor(Date.now() / 1000);

function jwt(payload: object): string {
  const enc = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  return `${enc({ alg: "RS256", typ: "JWT" })}.${enc(payload)}.SIGNATUREPART${Math.random().toString(36).slice(2)}`;
}

const OLD_TOKEN = jwt({ iat: NOW - 500, exp: NOW + 100, marker: "old" });
const NEW_TOKEN = jwt({ iat: NOW - 10, exp: NOW + 900, marker: "new", sub: "auth0|visible-sub" });
const EXPIRED_TOKEN = jwt({ iat: NOW - 5000, exp: NOW - 1000, marker: "expired" });
const REFRESH = "REFRESH_TOKEN_MARKER";
const ID_TOKEN = "ID_TOKEN_MARKER";

let session: unknown = null;
let sessionThrows = false;
let getAccessTokenCalls = 0;

before(() => {
  mock.module("@/lib/auth0", {
    namedExports: {
      auth0: {
        getSession: async () => {
          if (sessionThrows) {
            throw new Error("boom");
          }
          return session;
        },
        getAccessToken: async () => {
          getAccessTokenCalls += 1;
        },
      },
    },
  });
});

beforeEach(() => {
  sessionThrows = false;
  getAccessTokenCalls = 0;
  env.VAULT_MIN_LEVEL = "18plus_estimated";
  session = {
    user: { sub: "auth0|secret-sub", email: "a@b.c" },
    tokenSet: { accessToken: "x.y.z", idToken: ID_TOKEN, refreshToken: REFRESH, expiresAt: NOW + 1, audience: "other" },
    accessTokens: [
      { accessToken: OLD_TOKEN, audience: COMMUNITY, expiresAt: NOW + 100 },
      { accessToken: NEW_TOKEN, audience: COMMUNITY, expiresAt: NOW + 900 },
      { accessToken: EXPIRED_TOKEN, audience: VAULT, expiresAt: NOW - 1000 },
    ],
  };
});

afterEach(() => {
  env.NODE_ENV = savedNodeEnv;
});

async function call() {
  const { GET } = await import("@/app/api/identity/tokens/route");
  return GET();
}

function assertHeaders(res: Response) {
  assert.equal(res.headers.get("Cache-Control"), "no-store");
  assert.equal(res.headers.get("Vary"), "Cookie");
  assert.equal(res.headers.get("Access-Control-Allow-Origin"), null);
}

test("401 with empty body and no-store headers when unauthenticated", async () => {
  session = null;
  const res = await call();
  assert.equal(res.status, 401);
  assert.equal(await res.text(), "");
  assertHeaders(res);
});

test("500 generic body with headers on internal failure", async () => {
  sessionThrows = true;
  const res = await call();
  assert.equal(res.status, 500);
  assertHeaders(res);
  assert.deepEqual(await res.json(), { error: "unavailable" });
});

test("body shape: decoded payload only (no header), shared selector picks the newest entry, no token-like fields", async () => {
  const res = await call();
  assert.equal(res.status, 200);
  assertHeaders(res);
  const body = await res.json();
  assert.deepEqual(body.tokens.map((t: { name: string; status: string }) => [t.name, t.status]), [
    ["community", "present"],
    ["vault", "expired"],
  ]);
  assert.equal("header" in body.tokens[0], false);
  assert.equal(body.tokens[0].payload.marker, "new");
  assert.equal(body.tokens[0].payload.sub, "auth0|visible-sub");
  assert.deepEqual(Object.keys(body.tokens[0]).sort(), ["audience", "name", "payload", "status"]);
  assert.equal(body.tokens[1].payload.marker, "expired");
});

test("no signature, token string, JWT-shaped value or token-like field name anywhere in the response", async () => {
  const text = await (await call()).text();
  for (const secret of [NEW_TOKEN, OLD_TOKEN, EXPIRED_TOKEN, "SIGNATUREPART"]) {
    assert.equal(text.includes(secret), false);
  }
  assert.doesNotMatch(text, /access_token|"token"|"signature"|"raw"|"header"|RS256|eyJ/);
  for (const value of allStrings(JSON.parse(text))) {
    assert.doesNotMatch(value, /^[\w-]+\.[\w-]+\.[\w-]+$/);
  }
});

test("not_loaded audiences are omitted; an unparseable token is not_loaded for that entry with no 500", async () => {
  (session as { accessTokens: unknown[] }).accessTokens = [
    { accessToken: "opaque-not-a-jwt", audience: COMMUNITY, expiresAt: NOW + 100 },
  ];
  const res = await call();
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { tokens: [] });
});

test("refresh token, id token and other session fields are never returned", async () => {
  const text = await (await call()).text();
  for (const forbidden of [REFRESH, ID_TOKEN, "secret-sub", "a@b.c", "x.y.z"]) {
    assert.equal(text.includes(forbidden), false, forbidden);
  }
});

test("decode is bounded: long strings truncated, deep nesting cut", async () => {
  const deep: Record<string, unknown> = {};
  let cursor = deep;
  for (let i = 0; i < 20; i += 1) {
    const next: Record<string, unknown> = {};
    cursor.n = next;
    cursor = next;
  }
  (session as { accessTokens: unknown[] }).accessTokens = [
    { accessToken: jwt({ iat: NOW - 1, exp: NOW + 500, big: "x".repeat(50_000), deep }), audience: COMMUNITY, expiresAt: NOW + 500 },
  ];
  const text = await (await call()).text();
  assert.equal(text.length < 10_000, true);
  assert.equal(text.includes("x".repeat(5_000)), false);
});

test("an age-like claim name is withheld and flagged by name only in the debug trail", async () => {
  (session as { accessTokens: unknown[] }).accessTokens = [
    {
      accessToken: jwt({ iat: NOW - 1, exp: NOW + 500, birthdate: "1990-01-01", estimated_age: 33, dob: "x", marker: "kept" }),
      audience: COMMUNITY,
      expiresAt: NOW + 500,
    },
  ];
  const logSpy = mock.method(console, "log", () => {});
  const res = await call();
  const logged = JSON.stringify(logSpy.mock.calls.map((c) => c.arguments));
  logSpy.mock.restore();
  const payload = (await res.json()).tokens[0].payload;
  assert.equal(payload.marker, "kept");
  for (const name of ["birthdate", "estimated_age", "dob"]) {
    assert.equal(name in payload, false, name);
  }
  assert.match(logged, /withheld/);
  assert.equal(logged.includes("1990-01-01"), false);
});

function allStrings(value: unknown): string[] {
  if (typeof value === "string") {
    return [value];
  }
  if (Array.isArray(value)) {
    return value.flatMap(allStrings);
  }
  if (typeof value === "object" && value !== null) {
    return Object.values(value).flatMap(allStrings);
  }
  return [];
}

test("never calls getAccessToken (cached-only)", async () => {
  await call();
  assert.equal(getAccessTokenCalls, 0);
});

test("works under NODE_ENV=production (no flag, no environment branch)", async () => {
  env.NODE_ENV = "production";
  const res = await call();
  assert.equal(res.status, 200);
});

test("token strings are never passed to console", async () => {
  const spies = (["log", "info", "warn", "error", "debug"] as const).map((level) =>
    mock.method(console, level, () => {}),
  );
  await call();
  session = null;
  await call();
  const logged = JSON.stringify(spies.flatMap((spy) => spy.mock.calls.map((c) => c.arguments)));
  for (const spy of spies) {
    spy.mock.restore();
  }
  for (const secret of [NEW_TOKEN, EXPIRED_TOKEN, OLD_TOKEN, REFRESH, ID_TOKEN, "visible-sub", "SIGNATUREPART"]) {
    assert.equal(logged.includes(secret), false);
  }
  assert.equal(logged.includes("eyJ"), false);
});

test("the default /api/identity body contains no JWT-shaped string", async () => {
  const { GET } = await import("@/app/api/identity/route");
  const res = await GET();
  assert.equal(res.status, 200);
  const walk = (value: unknown): string[] => {
    if (typeof value === "string") {
      return [value];
    }
    if (Array.isArray(value)) {
      return value.flatMap(walk);
    }
    if (typeof value === "object" && value !== null) {
      return Object.values(value).flatMap(walk);
    }
    return [];
  };
  for (const text of walk(await res.json())) {
    assert.doesNotMatch(text, /^[\w-]+\.[\w-]+\.[\w-]+$/);
  }
});
