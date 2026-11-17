/**
 * Tests for POST /api/demo-reset (fetch and session mocked; no network).
 */
import { test, mock, before, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";

const env = process.env as Record<string, string | undefined>;
const SUB = "auth0|abc/123";
const REC_16 = { level: "16plus_estimated", provider: "persona", method: "selfie", verified_at: "2026-10-01T00:00:00Z" };
const REC_18 = { level: "18plus_estimated", provider: "persona", method: "selfie", verified_at: "2026-10-02T00:00:00Z" };

class FakeUnauthenticatedError extends Error {
  constructor() {
    super("No authenticated session.");
    this.name = "UnauthenticatedError";
  }
}

let sessionUserId: string | null = SUB;
let requireUserIdCalls = 0;
type Call = { url: string; method: string; headers: Record<string, string>; body: string | undefined };
let calls: Call[] = [];
let storedOsa: unknown;
let tokenStatus = 200;
let getStatus = 200;
let patchStatus = 200;
const realFetch = globalThis.fetch;

before(() => {
  mock.module("@/lib/auth/session", {
    namedExports: {
      UnauthenticatedError: FakeUnauthenticatedError,
      requireUserId: async () => {
        requireUserIdCalls += 1;
        if (sessionUserId === null) {
          throw new FakeUnauthenticatedError();
        }
        return sessionUserId;
      },
    },
  });
});

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

beforeEach(async () => {
  sessionUserId = SUB;
  requireUserIdCalls = 0;
  calls = [];
  storedOsa = { verifications: [REC_16, REC_18] };
  tokenStatus = 200;
  getStatus = 200;
  patchStatus = 200;
  env.AUTH0_DOMAIN = "tenant.example.auth0.com";
  env.AUTH0_MGMT_CLIENT_ID = "mgmt-id";
  env.AUTH0_MGMT_CLIENT_SECRET = "mgmt-secret";
  env.APP_BASE_URL = "http://localhost:3000";
  const { resetManagementTokenCache } = await import("@/lib/demoReset/managementClient");
  resetManagementTokenCache();
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const headers = (init?.headers ?? {}) as Record<string, string>;
    const method = init?.method ?? "GET";
    calls.push({ url, method, headers, body: typeof init?.body === "string" ? init.body : undefined });
    if (url.endsWith("/oauth/token")) {
      return json(tokenStatus, { access_token: "mgmt-token", expires_in: 86400 });
    }
    if (method === "GET") {
      return json(getStatus, { app_metadata: { osa: storedOsa } });
    }
    return json(patchStatus, {});
  }) as typeof fetch;
});

afterEach(() => {
  globalThis.fetch = realFetch;
});

function req(body: unknown, headers: Record<string, string> = {}, raw?: string): Request {
  return new Request("http://localhost:3000/api/demo-reset", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: raw ?? JSON.stringify(body),
  });
}

async function call(request: Request) {
  const { POST } = await import("@/app/api/demo-reset/route");
  return POST(request);
}

const patchCall = () => calls.find((c) => c.method === "PATCH");
const ENCODED = encodeURIComponent(SUB);

test("401 with no body and no-store when there is no session; no Management call", async () => {
  sessionUserId = null;
  const res = await call(req({ target: "all" }));
  assert.equal(res.status, 401);
  assert.equal(await res.text(), "");
  assert.equal(res.headers.get("Cache-Control"), "no-store");
  assert.equal(calls.length, 0);
});

test("400 for an unknown or missing target, bad JSON; nothing is called", async () => {
  for (const body of [{ target: "21" }, { target: "ALL" }, {}, { target: ["all"] }, { target: null }]) {
    const res = await call(req(body));
    assert.equal(res.status, 400);
  }
  const bad = await call(req(null, {}, "{not json"));
  assert.equal(bad.status, 400);
  assert.equal(calls.length, 0);
});

test("415 without a JSON content type; 403 on a foreign Origin", async () => {
  const noType = new Request("http://localhost:3000/api/demo-reset", { method: "POST", headers: { "Content-Type": "text/plain" }, body: '{"target":"all"}' });
  assert.equal((await call(noType)).status, 415);
  const foreign = await call(req({ target: "all" }, { Origin: "https://evil.example" }));
  assert.equal(foreign.status, 403);
  assert.equal(calls.length, 0);
  const same = await call(req({ target: "all" }, { Origin: "http://localhost:3000" }));
  assert.equal(same.status, 200);
});

test("an extra user id, email or query param in the body is ignored; the session sub is used", async () => {
  const res = await call(req({ target: "all", userId: "auth0|victim", sub: "auth0|victim", email: "v@x.y" }));
  assert.equal(res.status, 200);
  const patch = patchCall();
  assert.ok(patch);
  assert.ok(patch.url.endsWith(`/api/v2/users/${ENCODED}`));
  assert.equal(calls.some((c) => c.url.includes("victim")), false);
  assert.equal(requireUserIdCalls, 1);
});

test("503 and no Management call when the Management env vars are missing", async () => {
  delete env.AUTH0_MGMT_CLIENT_SECRET;
  const res = await call(req({ target: "all" }));
  assert.equal(res.status, 503);
  assert.equal((await res.json()).error, "not_configured");
  assert.equal(calls.length, 0);
  assert.equal(res.headers.get("Cache-Control"), "no-store");
});

test("Clear All: token request, then a single PATCH with osa null and the bearer token; redirect to a fresh login", async () => {
  const res = await call(req({ target: "all" }));
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("Cache-Control"), "no-store");
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.equal(body.target, "all");
  assert.equal(body.redirectTo, "/auth/login?returnTo=%2F");
  const token = calls[0];
  assert.equal(token.url, "https://tenant.example.auth0.com/oauth/token");
  assert.deepEqual(JSON.parse(token.body ?? "{}"), {
    grant_type: "client_credentials",
    client_id: "mgmt-id",
    client_secret: "mgmt-secret",
    audience: "https://tenant.example.auth0.com/api/v2/",
  });
  assert.equal(calls.filter((c) => c.method === "GET").length, 0);
  const patch = patchCall();
  assert.ok(patch);
  assert.equal(patch.url, `https://tenant.example.auth0.com/api/v2/users/${ENCODED}`);
  assert.equal(patch.headers.Authorization, "Bearer mgmt-token");
  assert.deepEqual(JSON.parse(patch.body ?? "{}"), { app_metadata: { osa: null } });
  assert.equal(JSON.stringify(body).includes("mgmt-"), false);
});

test("Clear 16 reads the record, then patches the remaining 18+ record", async () => {
  const res = await call(req({ target: "16" }));
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.removed, 1);
  const get = calls.find((c) => c.method === "GET");
  assert.ok(get);
  assert.equal(get.url, `https://tenant.example.auth0.com/api/v2/users/${ENCODED}?fields=app_metadata&include_fields=true`);
  assert.equal(get.headers.Authorization, "Bearer mgmt-token");
  assert.deepEqual(JSON.parse(patchCall()?.body ?? "{}"), { app_metadata: { osa: { verifications: [REC_18] } } });
});

test("Clear 18 with only a 16+ record skips the PATCH but still redirects to a fresh login", async () => {
  storedOsa = { verifications: [REC_16] };
  const res = await call(req({ target: "18" }));
  assert.equal(res.status, 200);
  assert.equal((await res.json()).removed, 0);
  assert.equal(patchCall(), undefined);
});

test("Clear 16 when the user has no osa at all is a quiet success", async () => {
  storedOsa = undefined;
  const res = await call(req({ target: "16" }));
  assert.equal(res.status, 200);
  assert.equal(patchCall(), undefined);
});

test("the Management token is cached across requests", async () => {
  await call(req({ target: "all" }));
  await call(req({ target: "all" }));
  assert.equal(calls.filter((c) => c.url.endsWith("/oauth/token")).length, 1);
  assert.equal(calls.filter((c) => c.method === "PATCH").length, 2);
});

test("a Management 429 (on the PATCH) maps to 429 rate_limited; the token endpoint 429 does too", async () => {
  patchStatus = 429;
  const res = await call(req({ target: "all" }));
  assert.equal(res.status, 429);
  assert.equal((await res.json()).error, "rate_limited");
  const { resetManagementTokenCache } = await import("@/lib/demoReset/managementClient");
  resetManagementTokenCache();
  patchStatus = 200;
  tokenStatus = 429;
  assert.equal((await call(req({ target: "all" }))).status, 429);
});

test("other Management failures (403, 500) map to 502 'failed' with no upstream body or secrets", async () => {
  patchStatus = 403;
  const res = await call(req({ target: "all" }));
  assert.equal(res.status, 502);
  const text = await res.text();
  assert.equal(JSON.parse(text).error, "failed");
  for (const secret of ["mgmt-secret", "mgmt-token", SUB]) {
    assert.equal(text.includes(secret), false);
  }
});
