/**
 * Unit tests for carts.ts, against the Slice 1b test plan
 * (docs/implementation/slice1b-test-plan.md, Area 2).
 *
 * Run with: node --test lib/store/carts.test.ts
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { addToCart, getCart, clearCart } from "./carts.ts";
import type { CartItem } from "./types";

function makeItem(overrides: Partial<CartItem> = {}): CartItem {
  return {
    catalogItemId: "item-1",
    name: "Test Item",
    price: 9.99,
    quantity: 1,
    addedAt: new Date().toISOString(),
    ...overrides,
  };
}

// Each test uses a fresh, randomly-generated userId so tests don't share
// state via the module-level Map, even though they run in the same process.
function freshUserId(label: string): string {
  return `${label}-${Math.random().toString(36).slice(2)}`;
}

test("addToCart on an empty cart creates a cart containing exactly that item", () => {
  const userId = freshUserId("u");
  const item = makeItem();
  addToCart(userId, item);
  assert.deepEqual(getCart(userId), [item]);
});

test("addToCart called a second time with a different item appends rather than overwrites", () => {
  const userId = freshUserId("u");
  const itemA = makeItem({ catalogItemId: "a" });
  const itemB = makeItem({ catalogItemId: "b" });
  addToCart(userId, itemA);
  addToCart(userId, itemB);
  const cart = getCart(userId);
  assert.equal(cart.length, 2);
  assert.ok(cart.some((i) => i.catalogItemId === "a"));
  assert.ok(cart.some((i) => i.catalogItemId === "b"));
});

test("getCart for a user who has never had addToCart called returns an empty cart, not undefined/error", () => {
  const userId = freshUserId("never-touched");
  const cart = getCart(userId);
  assert.deepEqual(cart, []);
});

test("per-user isolation: addToCart(userA) then getCart(userB) returns empty for B", () => {
  const userA = freshUserId("A");
  const userB = freshUserId("B");
  addToCart(userA, makeItem());
  assert.deepEqual(getCart(userB), []);
});

test("per-user isolation, both directions: A's cart contains only itemX, B's contains only itemY", () => {
  const userA = freshUserId("A");
  const userB = freshUserId("B");
  const itemX = makeItem({ catalogItemId: "x" });
  const itemY = makeItem({ catalogItemId: "y" });
  addToCart(userA, itemX);
  addToCart(userB, itemY);
  assert.deepEqual(getCart(userA).map((i) => i.catalogItemId), ["x"]);
  assert.deepEqual(getCart(userB).map((i) => i.catalogItemId), ["y"]);
});

test("clearCart empties that user's cart", () => {
  const userId = freshUserId("u");
  addToCart(userId, makeItem());
  clearCart(userId);
  assert.deepEqual(getCart(userId), []);
});

test("clearCart on a user with no existing cart entry does not throw (no-op)", () => {
  const userId = freshUserId("never-added");
  assert.doesNotThrow(() => clearCart(userId));
  assert.deepEqual(getCart(userId), []);
});

test("clearCart(userA) does not affect getCart(userB)'s contents", () => {
  const userA = freshUserId("A");
  const userB = freshUserId("B");
  addToCart(userA, makeItem({ catalogItemId: "a" }));
  addToCart(userB, makeItem({ catalogItemId: "b" }));
  clearCart(userA);
  assert.deepEqual(getCart(userA), []);
  assert.deepEqual(getCart(userB).map((i) => i.catalogItemId), ["b"]);
});

test('documents that duplicate rapid addToCart calls are NOT deduplicated (known gap, see docs/implementation/slice1a-design-note.md Determined-Later Item #4)', () => {
  const userId = freshUserId("dup");
  const item = makeItem();
  addToCart(userId, item);
  addToCart(userId, item);
  const cart = getCart(userId);
  // Current (imperfect, accepted) behavior: two separate entries, not merged
  // or deduplicated. If storefront-engineer later adds dedup/idempotency
  // protection, THIS test must be updated to match the new intended
  // behavior, not deleted.
  assert.equal(cart.length, 2);
});

test("getCart returns a snapshot, not a live reference — mutating the returned array does not affect stored state", () => {
  const userId = freshUserId("u");
  addToCart(userId, makeItem());
  const snapshot = getCart(userId);
  snapshot.push(makeItem({ catalogItemId: "sneaky" }));
  assert.equal(getCart(userId).length, 1);
});
