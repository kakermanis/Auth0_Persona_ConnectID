/**
 * Tests for Vault purchase rules (docs/implementation/slice3b-design-note.md Decision 4,
 * Tests 4 and 5): createOrder re-checks every line with a fresh
 * server-built context per call and refuses the whole order if any line is
 * not allowed. The context builder is injected, so lib/store stays free of
 * Next.js and the session.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createOrder, OrderNotAllowedError, ORDER_NOT_ALLOWED_MESSAGE } from "./orders.ts";
import { addToCart, getCart } from "./carts.ts";
import type { CartItem, VerificationContext } from "./types";

function line(id: string, overrides: Partial<CartItem> = {}): CartItem {
  return { catalogItemId: id, name: id, price: 10, quantity: 1, addedAt: new Date().toISOString(), ...overrides };
}

function user(label: string): string {
  return `${label}-${Math.random().toString(36).slice(2)}`;
}

const ALLOWED_18: () => Promise<VerificationContext> = async () => ({ tier2: "18plus_estimated" });
const NONE: () => Promise<VerificationContext> = async () => ({});

test("the refusal message is exactly the specified neutral text", () => {
  assert.equal(ORDER_NOT_ALLOWED_MESSAGE, "This order includes items that need an 18+ age check. Please check your access and try again.");
});

test("a store-only cart succeeds with no Vault access", async () => {
  const userId = user("store");
  addToCart(userId, line("book-manga-flamewing-vol1"));
  const order = await createOrder(userId, NONE);
  assert.equal(order.items.length, 1);
});

test("a cart with a Vault line is refused as a whole when the context no longer allows it, and the cart is left intact", async () => {
  const userId = user("vault");
  addToCart(userId, line("book-manga-flamewing-vol1"));
  addToCart(userId, line("vault-game-gloomwood-night", { minVerification: "18plus_estimated", rating: "R18+" }));
  await assert.rejects(() => createOrder(userId, NONE), OrderNotAllowedError);
  assert.equal(getCart(userId).length, 2);
});

test("a mixed cart succeeds when the fresh context allows the Vault line", async () => {
  const userId = user("mixed");
  addToCart(userId, line("book-manga-flamewing-vol1"));
  addToCart(userId, line("vault-game-gloomwood-night"));
  const order = await createOrder(userId, ALLOWED_18);
  assert.equal(order.items.length, 2);
  assert.deepEqual(getCart(userId), []);
});

test("a stale snapshot cannot satisfy the check: the cart's own label, rating and advisory are ignored", async () => {
  const userId = user("stale");
  addToCart(userId, line("vault-game-gloomwood-night", { minVerification: "none", rating: undefined, contentAdvisory: undefined }));
  await assert.rejects(() => createOrder(userId, NONE), OrderNotAllowedError);
});

test("the context is built fresh on every call, from the cart's actual lines", async () => {
  const userId = user("fresh");
  const seen: string[][] = [];
  const builder = async (items: { id: string }[]) => {
    seen.push(items.map((i) => i.id));
    return { tier2: "18plus_estimated" } as VerificationContext;
  };
  addToCart(userId, line("vault-game-gloomwood-night"));
  await createOrder(userId, builder as never);
  addToCart(userId, line("vault-manga-nightlantern-vol1"));
  await createOrder(userId, builder as never);
  assert.deepEqual(seen, [["vault-game-gloomwood-night"], ["vault-manga-nightlantern-vol1"]]);
});

test("a line whose catalog item no longer exists refuses the order (cannot be re-validated)", async () => {
  const userId = user("gone");
  addToCart(userId, line("no-such-item-anywhere"));
  await assert.rejects(() => createOrder(userId, ALLOWED_18), OrderNotAllowedError);
});

test("the error and message carry no age, estimate, outcome or reason", () => {
  assert.doesNotMatch(ORDER_NOT_ALLOWED_MESSAGE, /estimat|verified|not_of_age|inconclusive|under|too young|outcome/i);
});

test("anonymous carts cannot hold a Vault item: the login-merge path posts through the same gated cart route", async () => {
  const { readFileSync } = await import("node:fs");
  const path = await import("node:path");
  const root = path.resolve(import.meta.dirname, "..", "..");
  const merge = readFileSync(path.join(root, "lib", "useAnonymousCartMerge.ts"), "utf8");
  assert.match(merge, /\/api\/cart/);
  assert.doesNotMatch(merge, /addToCart\(\s*userId/);
});
