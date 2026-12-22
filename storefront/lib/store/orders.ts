/**
 * storefront/lib/store/orders.ts
 *
 * Plain, framework-agnostic mock order-creation module. Per
 * docs/implementation/slice1a-design-note.md ("Checkout / Cart") — note the signature is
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
import { findItemsForContext, getCatalogItem } from "./catalog.ts";
import type { CartItem, Order, VerificationContext } from "./types";

class EmptyCartError extends Error {
  constructor(userId: string) {
    super(`Cannot create an order for user "${userId}": cart is empty.`);
    this.name = "EmptyCartError";
  }
}

/**
 * The exact refusal text (docs/implementation/slice3b-design-note.md Decision 4). Neutral:
 * it gives no age, estimate, outcome or reason beyond access not being
 * confirmed.
 */
export const ORDER_NOT_ALLOWED_MESSAGE =
  "This order includes items that need an 18+ age check. Please check your access and try again.";

class OrderNotAllowedError extends Error {
  constructor() {
    super(ORDER_NOT_ALLOWED_MESSAGE);
    this.name = "OrderNotAllowedError";
  }
}

export { EmptyCartError, OrderNotAllowedError };

/**
 * Builds the VerificationContext for the cart's lines, fresh on every call
 * and server-side (the caller supplies the builder, so lib/store stays free
 * of Next.js and the session). It receives the real catalog items for the
 * lines, so only the thresholds those lines need are consulted.
 */
export type ContextBuilder = (items: ReturnType<typeof findItemsForContext>) => Promise<VerificationContext>;

function generateOrderId(): string {
  // Mock order id — no real order/payment system behind this (Slice 1b is
  // a mock checkout flow per docs/buildPlan.md Slice 1 goal).
  return `order_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Re-resolves EVERY line through the same lookup the cart path uses, with a
 * fresh context built per call from the current session. The cart's own
 * snapshot (label, rating, advisory) is display data and never proof of
 * eligibility. If any line is not allowed, or its item no longer exists, the
 * whole order is refused and the cart is left untouched.
 */
async function assertEveryLineAllowed(items: CartItem[], buildContext: ContextBuilder): Promise<void> {
  const context = await buildContext(findItemsForContext(items.map((item) => item.catalogItemId)));
  for (const item of items) {
    if (getCatalogItem(item.catalogItemId, context) === undefined) {
      console.log("[debug] createOrder: a line is not allowed, order refused");
      throw new OrderNotAllowedError();
    }
  }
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
export async function createOrder(userId: string, buildContext: ContextBuilder): Promise<Order> {
  const items = getCart(userId);

  if (items.length === 0) {
    throw new EmptyCartError(userId);
  }

  await assertEveryLineAllowed(items, buildContext);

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
