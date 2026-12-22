/**
 * Unit tests for gatedRefresh.ts (pure) and for proxy.ts's gated token
 * refresh (docs/implementation/slice2a-design-note.md Decision 2, end-to-end step 1).
 */
import { test, mock, before, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { NextRequest, NextResponse } from "next/server";
import { gatedRefreshFor, tokenOptionsFor } from "./gatedRefresh.ts";
import { resolveGateConfig, buildTokenRequestScope } from "./verificationConfig.ts";

const COMMUNITY_AUD = "https://api.kitsunekollective.demo/community-lounge";
const savedEnv = process.env.VAULT_MIN_LEVEL;

afterEach(() => {
  if (savedEnv === undefined) {
    delete process.env.VAULT_MIN_LEVEL;
  } else {
    process.env.VAULT_MIN_LEVEL = savedEnv;
  }
});

test("gatedRefreshFor matches /community and its subpaths", () => {
  const exact = gatedRefreshFor("/community");
  const sub = gatedRefreshFor("/community/lounge");
  assert.equal(exact?.audience, COMMUNITY_AUD);
  assert.deepEqual(sub, exact);
});

test("gatedRefreshFor does not match look-alike or other paths", () => {
  assert.equal(gatedRefreshFor("/communityfoo"), null);
  assert.equal(gatedRefreshFor("/"), null);
  assert.equal(gatedRefreshFor("/catalog"), null);
  assert.equal(gatedRefreshFor("/auth/login"), null);
});

test("gatedRefreshFor matches /vault only when VAULT_MIN_LEVEL is valid", () => {
  process.env.VAULT_MIN_LEVEL = "18plus_estimated";
  assert.equal(gatedRefreshFor("/vault")?.audience, "https://api.kitsunekollective.demo/vault");
  delete process.env.VAULT_MIN_LEVEL;
  assert.equal(gatedRefreshFor("/vault"), null);
  process.env.VAULT_MIN_LEVEL = "nonsense";
  assert.doesNotThrow(() => gatedRefreshFor("/vault/x"));
  assert.equal(gatedRefreshFor("/vault/x"), null);
});

test("tokenOptionsFor builds audience and the request scope from the config", () => {
  const resolved = resolveGateConfig("16plus", {});
  assert.ok(resolved.ok);
  assert.deepEqual(tokenOptionsFor(resolved.config), {
    audience: resolved.config.audience,
    scope: buildTokenRequestScope(resolved.config),
  });
  assert.deepEqual(gatedRefreshFor("/community"), tokenOptionsFor(resolved.config));
});

// --- proxy ---

let middlewareRes: NextResponse;
let calls: unknown[][] = [];
let getAccessTokenImpl: (...args: unknown[]) => Promise<unknown>;
let proxy: (request: NextRequest) => Promise<NextResponse>;

before(async () => {
  mock.module("@/lib/auth0", {
    namedExports: {
      auth0: {
        middleware: async () => middlewareRes,
        getAccessToken: async (...args: unknown[]) => {
          calls.push(args);
          return getAccessTokenImpl(...args);
        },
      },
    },
  });
  ({ proxy } = await import("../../proxy.ts"));
});

beforeEach(() => {
  middlewareRes = NextResponse.next();
  calls = [];
  getAccessTokenImpl = async () => ({ token: "x" });
  process.env.VAULT_MIN_LEVEL = "18plus_estimated";
});

function requestFor(path: string, headers: Record<string, string> = {}): NextRequest {
  return new NextRequest(`http://localhost:3000${path}`, { headers });
}

const SESSION = { cookie: "__session=abc" };

test("proxy refreshes with (request, res, {audience, scope}) for /community", async () => {
  const request = requestFor("/community", SESSION);
  const result = await proxy(request);
  assert.equal(result, middlewareRes);
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], request);
  assert.equal(calls[0][1], middlewareRes);
  assert.deepEqual(calls[0][2], gatedRefreshFor("/community"));
});

test("proxy accepts a chunked __session__0 cookie", async () => {
  await proxy(requestFor("/community", { cookie: "__session__0=abc" }));
  assert.equal(calls.length, 1);
});

test("proxy does not refresh for other paths", async () => {
  await proxy(requestFor("/catalog", SESSION));
  await proxy(requestFor("/communityfoo", SESSION));
  await proxy(requestFor("/auth/login", SESSION));
  assert.equal(calls.length, 0);
});

test("proxy does not refresh for anonymous requests", async () => {
  const result = await proxy(requestFor("/community"));
  assert.equal(result, middlewareRes);
  assert.equal(calls.length, 0);
});

test("proxy does not refresh for prefetch requests", async () => {
  await proxy(requestFor("/community", { ...SESSION, "next-router-prefetch": "1" }));
  assert.equal(calls.length, 0);
});

test("proxy swallows a thrown getAccessToken and returns the same response", async () => {
  getAccessTokenImpl = async () => {
    throw new Error("token endpoint down");
  };
  const warn = mock.method(console, "warn", () => {});
  const result = await proxy(requestFor("/community", SESSION));
  assert.equal(result, middlewareRes);
  assert.equal(warn.mock.calls.length, 1);
  assert.deepEqual(warn.mock.calls[0].arguments, ["gated token refresh failed", "Error"]);
  warn.mock.restore();
});

test("proxy and page guard pass identical options", async () => {
  await proxy(requestFor("/community", SESSION));
  const proxyOptions = calls[0][2];
  const resolved = resolveGateConfig("16plus", {});
  assert.ok(resolved.ok);
  assert.deepEqual(proxyOptions, tokenOptionsFor(resolved.config));
});

test("proxy refreshes /vault with the page guard's 18plus options when VAULT_MIN_LEVEL is valid", async () => {
  await proxy(requestFor("/vault", SESSION));
  assert.equal(calls.length, 1);
  const resolved = resolveGateConfig("18plus", { VAULT_MIN_LEVEL: "18plus_estimated" });
  assert.ok(resolved.ok);
  assert.deepEqual(calls[0][2], tokenOptionsFor(resolved.config));
});

test("proxy does not refresh /vault when VAULT_MIN_LEVEL is missing", async () => {
  delete process.env.VAULT_MIN_LEVEL;
  await proxy(requestFor("/vault", SESSION));
  assert.equal(calls.length, 0);
});
