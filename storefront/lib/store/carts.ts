/**
 * storefront/lib/store/carts.ts
 *
 * Plain, framework-agnostic per-user cart module. Per
 * docs/implementation/slice1a-design-note.md ("Checkout / Cart") and
 * docs/solutionArchitecture.md (Principle 3 — per-user, cross-channel
 * state):
 *
 *   - Carts are tracked per-userId (the Auth0 `sub`-derived string), NOT
 *     per-session — this is what makes cross-channel shopping possible
 *     (add via web, check out via the future MCP path, or vice versa).
 *   - addToCart is append-only: it never overwrites an existing cart, it
 *     adds a new line item to it.
 *   - No Next.js-specific imports here (no `next/server`, no cookies/session
 *     APIs) — this module must remain importable unchanged by a future
 *     standalone MCP server process.
 *
 * ACKNOWLEDGED, DOCUMENTED GAP (per the design note, Determined-Later Item
 * #4 and Challenges & Assessment): this cart store is a single in-memory
 * `Map<userId, CartItem[]>`. It does not survive a server restart. This is
 * an accepted limitation for a Slice 1b demo, not a silent oversight — see
 * also orders.ts for the related read-then-clear race-condition gap.
 */

import type { CartItem } from "./types";

/** In-memory, per-user cart store. Lost on server restart — see file header. */
const carts = new Map<string, CartItem[]>();

/**
 * Appends an item to the given user's cart. Never overwrites the existing
 * cart — this is additive by design (docs/implementation/slice1a-design-note.md).
 *
 * Callers (API routes) are responsible for having already resolved this
 * CartItem from a VerificationContext-filtered catalog.ts lookup — this
 * function itself does not re-check tier/verification, per the "view and
 * purchase share one gate" decision. It also does not accept a bare
 * catalog item id, precisely so there is no route that could add an item
 * to a cart by id alone without going through that catalog gate first.
 */
export function addToCart(userId: string, item: CartItem): CartItem[] {
  const existing = carts.get(userId) ?? [];
  const updated = [...existing, item];
  carts.set(userId, updated);
  return updated;
}

/**
 * Returns the given user's current cart (a snapshot copy, not a live
 * reference — mutating the returned array does not affect stored state).
 * Returns an empty array for a user with no cart yet, never undefined.
 */
export function getCart(userId: string): CartItem[] {
  return [...(carts.get(userId) ?? [])];
}

/**
 * Clears the given user's cart entirely. Used by orders.ts#createOrder
 * after a cart has been read and turned into an order.
 */
export function clearCart(userId: string): void {
  carts.set(userId, []);
}
