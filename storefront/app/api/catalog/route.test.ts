/**
 * Integration tests for GET /api/catalog, against
 * docs/implementation/slice1b-test-plan.md Area 5 ("Catalog route(s)").
 *
 * Uses node:test's built-in mock.module (--experimental-test-module-mocks)
 * to stub the resolveUserId()/buildVerificationContext() seam rather than
 * a real Auth0 session — per testing-strategist's decided approach, this
 * is the correct boundary for testing each route's OWN defense-in-depth
 * logic (server-constructed VerificationContext, ignoring client-supplied
 * tier params) independently of how the session was actually obtained.
 *
 * Run with:
 *   node --experimental-test-module-mocks \
 *        --import=./test-support/register-alias-loader.mjs \
 *        --test app/api/**\/route.test.ts
 */
import { test, mock, before } from "node:test";
import assert from "node:assert/strict";

// buildVerificationContext always returns {} in Slice 1b (no real claims
// exist yet) — mocking it here still proves the route calls it rather
// than reading a tier value from the request itself.
let contextForTest: { tier2?: string } = {};

before(() => {
  mock.module("@/lib/auth/verificationContext", {
    namedExports: {
      buildVerificationContext: async () => contextForTest,
    },
  });
});

test("GET /api/catalog with no session returns only Tier-0 items (happy path + backstop)", async () => {
  const { GET } = await import("@/app/api/catalog/route");
  const { NextRequest } = await import("next/server");
  const req = new NextRequest("http://localhost/api/catalog");
  const res = await GET(req);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.ok(Array.isArray(body.items));
  assert.ok(body.items.length > 0);
  // Every real catalog.json item is explicitly minVerification: "none" —
  // assert none of the returned items require anything higher.
  for (const item of body.items) {
    assert.ok(
      item.minVerification === undefined || item.minVerification === "none",
      `unexpected gated item leaked through: ${item.id} (${item.minVerification})`,
    );
  }
});

test("GET /api/catalog ignores a client-supplied tier/verification query param — no effect on results (adversarial path)", async () => {
  const { GET } = await import("@/app/api/catalog/route");
  const { NextRequest } = await import("next/server");

  const plainReq = new NextRequest("http://localhost/api/catalog");
  const plainRes = await GET(plainReq);
  const plainBody = await plainRes.json();

  const adversarialReq = new NextRequest(
    "http://localhost/api/catalog?maxTier=2&minVerification=18plus_verified",
  );
  const adversarialRes = await GET(adversarialReq);
  const adversarialBody = await adversarialRes.json();

  assert.deepEqual(
    adversarialBody.items.map((i: { id: string }) => i.id).sort(),
    plainBody.items.map((i: { id: string }) => i.id).sort(),
    "supplying ?maxTier=2/?minVerification=18plus_verified must not change the result set",
  );
});

test("GET /api/catalog?q= applies the same Tier-0 filter as the plain listing (search is not a bypass)", async () => {
  const { GET } = await import("@/app/api/catalog/route");
  const { NextRequest } = await import("next/server");
  const req = new NextRequest("http://localhost/api/catalog?q=manga");
  const res = await GET(req);
  const body = await res.json();
  assert.ok(Array.isArray(body.items));
  for (const item of body.items) {
    assert.ok(item.minVerification === undefined || item.minVerification === "none");
  }
});


// ---- the public catalog API never returns Vault items, even for a verified 18+ caller ----

test("GET /api/catalog (list and search) never returns a Vault item, with a Vault-level context", async () => {
  contextForTest = { tier2: "18plus_verified" };
  const { GET } = await import("@/app/api/catalog/route");
  const { NextRequest } = await import("next/server");
  for (const url of ["http://localhost/api/catalog", "http://localhost/api/catalog?q=Gloomwood", "http://localhost/api/catalog?q=Likely"]) {
    const res = await GET(new NextRequest(url));
    const body = await res.json();
    assert.equal(body.items.some((i: { id: string }) => i.id.startsWith("vault-")), false, url);
    assert.equal(body.items.some((i: { rating?: string }) => i.rating !== undefined), false, url);
  }
});

test("GET /api/catalog/[id] for a Vault id is 404 (the cart path resolves Vault ids; the public API does not serve them)", async () => {
  contextForTest = { tier2: "18plus_verified" };
  const { GET } = await import("@/app/api/catalog/[id]/route");
  const res = await GET(new Request("http://localhost/api/catalog/vault-game-gloomwood-night"), {
    params: Promise.resolve({ id: "vault-game-gloomwood-night" }),
  });
  assert.equal(res.status, 404);
});
