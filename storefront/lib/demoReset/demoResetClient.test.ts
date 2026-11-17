/**
 * Tests for the browser-side Demo Reset request helper.
 */
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { requestDemoReset } from "./demoResetClient.ts";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

function stub(status: number, body: unknown) {
  const seen: { url: string; init?: RequestInit }[] = [];
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    seen.push({ url, init });
    return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  }) as typeof fetch;
  return seen;
}

test("posts only the target and returns the redirect", async () => {
  const seen = stub(200, { ok: true, target: "16", removed: 1, redirectTo: "/auth/login?returnTo=%2F" });
  const result = await requestDemoReset("16");
  assert.deepEqual(result, { ok: true, redirectTo: "/auth/login?returnTo=%2F" });
  assert.equal(seen[0].url, "/api/demo-reset");
  assert.equal(seen[0].init?.method, "POST");
  assert.deepEqual(JSON.parse(String(seen[0].init?.body)), { target: "16" });
});

test("a redirect that is not a same-site path is refused", async () => {
  for (const redirectTo of ["https://evil.example/", "//evil.example", "javascript:alert(1)", 7]) {
    stub(200, { ok: true, redirectTo });
    assert.deepEqual(await requestDemoReset("all"), { ok: false, error: "failed" });
  }
});

test("known error codes pass through; anything else is 'failed'", async () => {
  stub(429, { error: "rate_limited" });
  assert.deepEqual(await requestDemoReset("all"), { ok: false, error: "rate_limited" });
  stub(503, { error: "not_configured" });
  assert.deepEqual(await requestDemoReset("all"), { ok: false, error: "not_configured" });
  stub(500, { error: "whatever" });
  assert.deepEqual(await requestDemoReset("all"), { ok: false, error: "failed" });
  globalThis.fetch = (async () => {
    throw new Error("offline");
  }) as typeof fetch;
  assert.deepEqual(await requestDemoReset("all"), { ok: false, error: "failed" });
});
