/**
 * Tests for the TEMPORARY dev-only GET /api/dev/token-claims route.
 */
import { test, mock, before, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";

const NS = "https://claims.kitsunekollective.demo/osa/";
let userId: string | null = "auth0|u";
let tokenCalls: unknown[] = [];
let getAccessTokenImpl: (opts: unknown) => Promise<{ token: string }>;
const savedNodeEnv = process.env.NODE_ENV;
const env = process.env as Record<string, string | undefined>;

function jwt(payload: object): string {
  const enc = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  return `${enc({ alg: "RS256" })}.${enc(payload)}.sig`;
}

before(() => {
  mock.module("@/lib/auth0", {
    namedExports: {
      auth0: {
        getAccessToken: async (opts: unknown) => {
          tokenCalls.push(opts);
          return getAccessTokenImpl(opts);
        },
      },
    },
  });
  mock.module("@/lib/auth/session", {
    namedExports: {
      resolveUserId: async () => userId,
      decodeJwtPayloadUnverified: (token: string) => {
        const parts = token.split(".");
        if (parts.length !== 3) return null;
        return JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
      },
    },
  });
});

beforeEach(() => {
  userId = "auth0|u";
  tokenCalls = [];
  env.NODE_ENV = "development";
  getAccessTokenImpl = async () => ({
    token: jwt({
      aud: "a",
      scope: "s",
      iat: 100,
      exp: 160,
      sub: "auth0|u",
      email: "x@y.z",
      [`${NS}claims`]: { "16plus_estimated": true },
      "https://other/claim": 1,
    }),
  });
});

afterEach(() => {
  env.NODE_ENV = savedNodeEnv;
});

async function call(query = "") {
  const { GET } = await import("@/app/api/dev/token-claims/route");
  const { NextRequest } = await import("next/server");
  return GET(new NextRequest(`http://localhost:3000/api/dev/token-claims${query}`));
}

test("404 outside development, before any session or token work", async () => {
  for (const mode of ["production", "test"]) {
    env.NODE_ENV = mode;
    const res = await call();
    assert.equal(res.status, 404, mode);
  }
  assert.equal(tokenCalls.length, 0);
});

test("401 with no detail when unauthenticated", async () => {
  userId = null;
  const res = await call();
  assert.equal(res.status, 401);
  assert.deepEqual(await res.json(), { error: "unauthenticated" });
  assert.equal(tokenCalls.length, 0);
});

test("returns only the allowlisted fields and the osa namespace", async () => {
  const res = await call();
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.deepEqual(Object.keys(body).sort(), [
    "aud",
    "exp",
    "expires_in_s",
    "iat",
    "scope",
    `${NS}claims`,
  ].sort());
  assert.equal(typeof body.expires_in_s, "number");
  const text = JSON.stringify(body);
  for (const forbidden of ["auth0|u", "x@y.z", "other", "sig", "token"]) {
    assert.equal(text.includes(forbidden), false, forbidden);
  }
});

test("uses the same options as the page guard and never refresh:true", async () => {
  await call("?gate=16plus");
  assert.deepEqual(tokenCalls[0], {
    audience: "https://api.kitsunekollective.demo/community-lounge",
    scope: "read:community_lounge write:community_lounge status:community_lounge",
  });
});

test("invalid token or thrown error returns a safe JSON error", async () => {
  getAccessTokenImpl = async () => ({ token: "opaque" });
  let res = await call();
  assert.equal(res.status, 502);
  assert.deepEqual(await res.json(), { error: "token_unavailable" });
  getAccessTokenImpl = async () => {
    throw new Error("boom with secret");
  };
  res = await call();
  assert.equal(res.status, 502);
  assert.equal(JSON.stringify(await res.json()).includes("secret"), false);
});

test("unknown gate value is rejected", async () => {
  const res = await call("?gate=nope");
  assert.equal(res.status, 400);
});
