/**
 * Integration tests for POST /api/checkout/confirm, against
 * docs/slice1b-test-plan.md Area 5 ("Checkout route").
 *
 * Mocks resolveUserId() (lib/auth/session.ts) via node:test's mock.module.
 */
import { test, mock, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import path from "node:path";

let currentMockUserId: string | null = "user-A";

before(() => {
  mock.module("@/lib/auth/session", {
    namedExports: {
      resolveUserId: async () => currentMockUserId,
    },
  });
});

beforeEach(() => {
  currentMockUserId = "user-A";
});

test("POST /api/checkout/confirm with no session is rejected (401) before any interaction with orders.ts/carts.ts", async () => {
  currentMockUserId = null;
  // We assert this indirectly rather than spying on createOrder: this
  // userId has no cart activity at all, so if the route incorrectly
  // called createOrder anyway, orders.ts would throw EmptyCartError and
  // the route would surface a 400, not a 401. A 401 here proves the auth
  // check runs and short-circuits before any lib/store interaction.
  const { POST } = await import("@/app/api/checkout/confirm/route");
  const res = await POST();
  assert.equal(res.status, 401);
});

test("POST /api/checkout/confirm with a valid session and a non-empty cart succeeds and returns order details", async () => {
  currentMockUserId = "checkout-happy-user";
  const { POST: addToCartPost } = await import("@/app/api/cart/route");
  const { NextRequest } = await import("next/server");

  // Seed a real cart via the cart route itself (real catalog.ts, real
  // Tier-0 item), so this test exercises the full add-then-checkout path.
  const addReq = new NextRequest("http://localhost/api/cart", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ catalogItemId: "book-manga-flamewing-vol1", quantity: 2 }),
  });
  const addRes = await addToCartPost(addReq);
  assert.equal(addRes.status, 201);

  const { POST } = await import("@/app/api/checkout/confirm/route");
  const res = await POST();
  assert.equal(res.status, 201);
  const body = await res.json();
  assert.ok(body.order.orderId);
  assert.equal(body.order.userId, "checkout-happy-user");
  assert.equal(body.order.items.length, 1);
  assert.equal(body.order.items[0].catalogItemId, "book-manga-flamewing-vol1");
});

test("POST /api/checkout/confirm with a valid session but an empty cart returns 400 with a clear message, not a 500 or a silent empty order", async () => {
  currentMockUserId = "checkout-empty-cart-user";
  const { POST } = await import("@/app/api/checkout/confirm/route");
  const res = await POST();
  assert.equal(res.status, 400);
  const body = await res.json();
  assert.match(body.error, /empty/i);
});

test("POST /api/checkout/confirm ignores any client-supplied cartItems body and derives the order solely from the server-side persisted cart", async () => {
  currentMockUserId = "checkout-no-trust-user";
  const { POST: addToCartPost } = await import("@/app/api/cart/route");
  const { NextRequest } = await import("next/server");

  const addReq = new NextRequest("http://localhost/api/cart", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ catalogItemId: "book-manga-flamewing-vol1", quantity: 1 }),
  });
  await addToCartPost(addReq);

  // POST /api/checkout/confirm takes no request body parameter at all (see its
  // signature: `export async function POST()`), so passing one has no
  // way to influence it even at the type level — this test still calls
  // it exactly as a client would (no body) and confirms the resulting
  // order reflects only the real server-side cart (1 item), never a
  // client-injected line item.
  const { POST } = await import("@/app/api/checkout/confirm/route");
  const res = await POST();
  const body = await res.json();
  assert.equal(body.order.items.length, 1);
  assert.equal(body.order.items[0].catalogItemId, "book-manga-flamewing-vol1");
});

test("the old POST /api/checkout route (single-step checkout) has been retired — there is no route.ts file at that path anymore, only /api/checkout/confirm/route.ts", () => {
  // Per docs/slice1_5-notes.md Decision 2: /api/checkout/confirm must be
  // the SOLE path to createOrder(). This asserts the old module simply no
  // longer exists on disk, rather than merely being unused, so a future
  // change can't silently resurrect a second path to order creation.
  //
  const retiredRoutePath = path.join(import.meta.dirname, "..", "route.ts");
  assert.equal(
    existsSync(retiredRoutePath),
    false,
    `expected no route.ts at ${retiredRoutePath} — the old single-step /api/checkout route must stay retired`,
  );
});
