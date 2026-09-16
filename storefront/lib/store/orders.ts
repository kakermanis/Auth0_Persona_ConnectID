/**
 * storefront/lib/store/orders.ts
 *
 * Plain, framework-agnostic mock order-creation module. Per
 * docs/slice1a-design-note.md ("Checkout / Cart") — note the signature is
 * `createOrder(userId)`, NOT `createOrder(userId, cartItems)`: checkout
 * reads the user's persisted cart via carts.ts#getCart, builds a mock
 * order from its contents, clears the cart via carts.ts#clearCart, and
 * returns the order record.
 *
 * No Next.js-specific imports here — this module must remain importable
 * unchanged by a future standalone MCP server process (Slice 3c's
 * `purchase_r18_item` tool calls this same function).
 *
 * ACKNOWLEDGED, DOCUMENTED GAPS (per the design note, Determined-Later Item
 * #4 and Challenges & Assessment — accepted for Slice 1b, not silently
 * absorbed):
 *   1. No idempotency/concurrency protection on the cart read-then-clear.
 *      Two rapid createOrder(userId) calls for the same user can race:
 *      both read the same non-empty cart before either clears it, and both
 *      could produce an order. This is an accepted gap for Slice 1b; full
 *      protection is not required until Slice 3c's purchase_r18_item is
 *      real. The cheap partial mitigation the design note calls out
 *      (reject checkout against an already-empty cart) IS applied below,
 *      since the note explicitly flags it as optional-but-welcome.
 *   2. In-memory-only state (via carts.ts) is lost on server restart.
 */

import { clearCart, getCart } from "./carts.ts";
import type { Order } from "./types";

class EmptyCartError extends Error {
  constructor(userId: string) {
    super(`Cannot create an order for user "${userId}": cart is empty.`);
    this.name = "EmptyCartError";
  }
}

export { EmptyCartError };

function generateOrderId(): string {
  // Mock order id — no real order/payment system behind this (Slice 1b is
  // a mock checkout flow per docs/buildPlan.md Slice 1 goal).
  return `order_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Reads the user's persisted cart, validates it's non-empty, creates a
 * mock order from its contents, clears the cart, and returns the order.
 *
 * Throws EmptyCartError if the user's cart is already empty — this is the
 * cheap partial mitigation for the documented read-then-clear race
 * (acknowledged gap #1 above): it doesn't eliminate the race, but it stops
 * a second/duplicate call against an already-cleared cart from silently
 * fabricating a zero-item order.
 */
export function createOrder(userId: string): Order {
  const items = getCart(userId);

  if (items.length === 0) {
    throw new EmptyCartError(userId);
  }

  const total = items.reduce((sum, item) => sum + item.price * item.quantity, 0);

  const order: Order = {
    orderId: generateOrderId(),
    userId,
    items,
    total: Math.round(total * 100) / 100,
    status: "created",
    createdAt: new Date().toISOString(),
  };

  clearCart(userId);

  return order;
}
