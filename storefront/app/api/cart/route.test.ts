/**
 * Integration tests for GET/POST /api/cart, against
 * docs/implementation/slice1b-test-plan.md Area 5 ("Cart route(s)").
 *
 * Mocks resolveUserId() (lib/auth/session.ts) via node:test's mock.module,
 * per testing-strategist's decided Area 5 approach. Uses real catalog.ts
 * (against the real catalog.json, all Tier 0) for the happy path, and a
 * fixture-path override for the ID-only-bypass test, which needs an item
 * labeled above Tier 0 — content not present in the real Slice 1b catalog.
 */
import { test, mock, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync, mkdtempSync, rmSync } from "node:fs";
import path from "node:path";
import os from "node:os";

let currentMockUserId: string | null = "user-A";

before(() => {
  mock.module("@/lib/auth/session", {
    namedExports: {
      resolveUserId: async () => currentMockUserId,
    },
  });
  mock.module("@/lib/auth/verificationContext", {
    namedExports: {
      buildVerificationContext: async () => ({}),
    },
  });
});

beforeEach(() => {
  currentMockUserId = "user-A";
});

test("GET /api/cart with no session returns 401", async () => {
  currentMockUserId = null;
  const { GET } = await import("@/app/api/cart/route");
  const res = await GET();
  assert.equal(res.status, 401);
});

test("POST /api/cart with no session returns 401 and does not mutate any cart", async () => {
  currentMockUserId = null;
  const { POST } = await import("@/app/api/cart/route");
  const { NextRequest } = await import("next/server");
  const req = new NextRequest("http://localhost/api/cart", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ catalogItemId: "book-manga-flamewing-vol1" }),
  });
  const res = await POST(req);
  assert.equal(res.status, 401);

  // Confirm no cart was created for any subsequent session either.
  currentMockUserId = "some-other-user-checking-nothing-leaked";
  const { GET } = await import("@/app/api/cart/route");
  const getRes = await GET();
  const body = await getRes.json();
  assert.deepEqual(body.items, []);
});

test("POST /api/cart with a valid session and a real Tier-0 item succeeds; item then appears via GET /api/cart for that same user", async () => {
  currentMockUserId = "user-happy-path";
  const { POST, GET } = await import("@/app/api/cart/route");
  const { NextRequest } = await import("next/server");
  const postReq = new NextRequest("http://localhost/api/cart", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ catalogItemId: "book-manga-flamewing-vol1", quantity: 1 }),
  });
  const postRes = await POST(postReq);
  assert.equal(postRes.status, 201);

  const getRes = await GET();
  const body = await getRes.json();
  assert.equal(body.items.length, 1);
  assert.equal(body.items[0].catalogItemId, "book-manga-flamewing-vol1");
});

test("Get-cart route only ever returns the calling session's own cart — no client-suppliable userId override", async () => {
  currentMockUserId = "owner-user";
  const { POST } = await import("@/app/api/cart/route");
  const { NextRequest } = await import("next/server");
  const postReq = new NextRequest("http://localhost/api/cart", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ catalogItemId: "book-manga-flamewing-vol2" }),
  });
  await POST(postReq);

  // A different session, even if it tries to smuggle owner-user's id via a
  // query param, must only ever see its own (empty) cart — the route takes
  // no userId param at all, so this proves there is no such override path.
  currentMockUserId = "attacker-user";
  const { GET } = await import("@/app/api/cart/route");
  const getRes = await GET();
  const body = await getRes.json();
  assert.deepEqual(body.items, []);
});

// --- ID-only-cart-bypass test: requires a gated (non-Tier-0) fixture item ---
let fixtureDir: string;
let fixturePath: string;

test("No ID-only bypass: adding an item id that exists in catalog.json but is above an empty VerificationContext is rejected (Principle 5)", async (t) => {
  fixtureDir = mkdtempSync(path.join(os.tmpdir(), "cart-bypass-test-"));
  fixturePath = path.join(fixtureDir, "catalog.json");
  writeFileSync(
    fixturePath,
    JSON.stringify([
      {
        id: "gated-vault-item",
        name: "Gated Vault Item",
        description: "Tier 2 only",
        price: 99,
        category: "vault",
        minVerification: "18plus_verified",
      },
    ]),
    "utf-8",
  );

  const catalog = await import("@/lib/store/catalog");
  catalog.__setCatalogPathForTests(fixturePath);

  t.after(() => {
    catalog.__resetCatalogPathForTests();
    rmSync(fixtureDir, { recursive: true, force: true });
  });

  currentMockUserId = "user-trying-bypass";
  const { POST, GET } = await import("@/app/api/cart/route");
  const { NextRequest } = await import("next/server");

  const req = new NextRequest("http://localhost/api/cart", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ catalogItemId: "gated-vault-item" }),
  });
  const res = await POST(req);
  assert.equal(res.status, 404, "expected the gated item to be rejected, not added");

  const getRes = await GET();
  const body = await getRes.json();
  assert.deepEqual(body.items, [], "the gated item must not have ended up in the cart");
});

test("POST /api/cart rejects a client-supplied item id that does not exist at all, same as the gated-item case", async () => {
  currentMockUserId = "user-nonexistent-id";
  const { POST } = await import("@/app/api/cart/route");
  const { NextRequest } = await import("next/server");
  const req = new NextRequest("http://localhost/api/cart", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ catalogItemId: "totally-made-up-id" }),
  });
  const res = await POST(req);
  assert.equal(res.status, 404);
});
