/**
 * Unit tests for orders.ts#createOrder, against the Slice 1b test plan
 * (docs/slice1b-test-plan.md, Area 3).
 *
 * Run with: node --test lib/store/orders.test.ts
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createOrder, EmptyCartError } from "./orders.ts";
import { addToCart, getCart } from "./carts.ts";
import type { CartItem } from "./types";

function makeItem(overrides: Partial<CartItem> = {}): CartItem {
  return {
    catalogItemId: "item-1",
    name: "Test Item",
    price: 10,
    quantity: 2,
    addedAt: new Date().toISOString(),
    ...overrides,
  };
}

function freshUserId(label: string): string {
  return `${label}-${Math.random().toString(36).slice(2)}`;
}

test("createOrder against a non-empty cart returns an order whose line items match the cart", () => {
  const userId = freshUserId("u");
  const item = makeItem();
  addToCart(userId, item);
  const order = createOrder(userId);
  assert.equal(order.userId, userId);
  assert.deepEqual(order.items, [item]);
  assert.equal(order.total, 20); // price 10 * quantity 2
  assert.equal(order.status, "created");
});

test("createOrder clears the user's cart as a side effect", () => {
  const userId = freshUserId("u");
  addToCart(userId, makeItem());
  createOrder(userId);
  assert.deepEqual(getCart(userId), []);
});

test("createOrder against an empty cart throws EmptyCartError (defined, intentional failure behavior — the optional partial-mitigation from the design note)", () => {
  const userId = freshUserId("empty");
  addToCart(userId, makeItem());
  createOrder(userId); // first call empties the cart
  assert.throws(() => createOrder(userId), EmptyCartError);
});

test("createOrder for a userId with no prior cart activity at all behaves identically to the empty-cart case", () => {
  const userId = freshUserId("never-touched");
  assert.throws(() => createOrder(userId), EmptyCartError);
});

test("calling createOrder twice back-to-back for the same user: second call (against the now-cleared cart) throws EmptyCartError — sequential baseline for the documented read-then-clear race (Determined-Later Item #4)", () => {
  const userId = freshUserId("race-baseline");
  addToCart(userId, makeItem());
  const first = createOrder(userId);
  assert.equal(first.items.length, 1);
  assert.throws(() => createOrder(userId), EmptyCartError);
});

test("createOrder(userA) does not read or clear userB's cart", () => {
  const userA = freshUserId("A");
  const userB = freshUserId("B");
  addToCart(userA, makeItem({ catalogItemId: "a" }));
  addToCart(userB, makeItem({ catalogItemId: "b" }));
  const orderA = createOrder(userA);
  assert.deepEqual(orderA.items.map((i) => i.catalogItemId), ["a"]);
  // userB's cart must be untouched.
  assert.deepEqual(getCart(userB).map((i) => i.catalogItemId), ["b"]);
});
