/**
 * Shared domain types for storefront/lib/store/*.
 *
 * Per docs/implementation/slice1a-design-note.md ("Open questions / risks"): CartItem/Order
 * types were intentionally left unspecified in the design note and are
 * defined here during Slice 1b implementation so that both the Next.js
 * storefront (now) and the Slice 3c MCP server (later) import the same
 * shapes rather than each redefining them ad hoc.
 *
 * IMPORTANT: nothing in this file (or anywhere else under lib/store/) may
 * import from `next/server`, cookies, or any Next.js-specific API. This
 * module boundary is what lets a future standalone MCP process import
 * lib/store directly (docs/solutionArchitecture.md, Principle 1).
 */

/**
 * The literal minimum-verification claim labels a catalog item can carry.
 * These are literal claim names, not an integer tier, per the Slice 1a
 * design note's "Catalog data" decision. `'none'` is the explicit,
 * recognized literal for "no claim required" (genuine Tier 0) — it is a
 * real, valid value, distinct from an omitted or unrecognized field, which
 * fall back to the most restrictive requirement instead (secure-by-default;
 * see resolveAllowedLabels in catalog.ts).
 */
export type MinVerificationLabel =
  | "none"
  | "16plus_estimated"
  | "16plus_verified"
  | "18plus_estimated"
  | "18plus_verified";

/**
 * A catalog item record as stored in catalog.json.
 */
export interface CatalogItem {
  id: string;
  name: string;
  description: string;
  price: number;
  category: string;
  /**
   * Minimum verification claim required to view/purchase this item.
   * Optional in the on-disk schema (an item may omit it), but per the
   * agreed content-authoring convention (docs/implementation/slice1a-design-note.md
   * "Implications for Slice 1b"), Tier 0 items should explicitly set this
   * to `'none'` rather than omit it, so "explicitly Tier 0" and "forgot to
   * label it" remain distinguishable. catalog.ts still defends against the
   * omitted case by treating it as unrecognized (see catalog.ts).
   */
  minVerification?: MinVerificationLabel | string;
  /**
   * Root-relative path to this item's product image (e.g.
   * "/images/catalog/book-manga-flamewing-vol1.svg"), served from
   * storefront/public/images/catalog/ — Next.js's standard `public/`
   * directory, per solution-architect's Slice 1.5 decision (see
   * docs/implementation/slice1_5-notes.md, Decision 1). Required, not optional: every
   * catalog item must have a real image (even if a generated placeholder)
   * rather than a silent fallback — an omission here is an authoring
   * mistake that should be loud, consistent with the secure-by-default
   * posture already used for minVerification. Do not assume a file
   * extension/format when rendering this value (content-specialist may use
   * .svg, .jpg, etc. — always read the actual value, never hardcode one).
   */
  imageUrl: string;
  /** Vault items only: the classification badge text, displayed as authored (docs/implementation/slice3b-design-note.md). */
  rating?: string;
  /** Vault items only: an optional advisory line, displayed as authored. */
  contentAdvisory?: string;
}

/**
 * The caller's held verification claims. Constructed by the caller (a
 * Next.js route from session claims, or — in Slice 3c — an MCP tool from
 * validated bearer-token claims) from claims it actually holds — never a
 * caller-supplied tier number. Slice 1b only ever constructs `{}`, since no
 * age-verification claims exist yet (docs/implementation/slice1a-design-note.md).
 */
export interface VerificationContext {
  tier1?: "16plus_estimated" | "16plus_verified";
  tier2?: "18plus_estimated" | "18plus_verified";
}

/**
 * A line item in a user's cart. Captures a snapshot of the catalog item at
 * add-to-cart time (price, name) alongside a quantity, so a later catalog
 * edit doesn't retroactively change what's already in a user's cart.
 */
export interface CartItem {
  catalogItemId: string;
  name: string;
  price: number;
  quantity: number;
  addedAt: string; // ISO timestamp
  /**
   * Display-only snapshots of the item's label, rating and advisory, so the
   * cart and payment views can show the 18+ badge without a second lookup.
   * NEVER proof of eligibility: createOrder re-checks every line afresh.
   */
  minVerification?: string;
  rating?: string;
  contentAdvisory?: string;
}

/**
 * A user's persisted cart: an ordered, append-only list of CartItems.
 */
export type Cart = CartItem[];

export type OrderStatus = "created";

/**
 * A mock order created by orders.ts#createOrder. This is a demo/mock
 * order record — there is no real payment or inventory system behind it
 * (see orders.ts for the documented, accepted gaps).
 */
export interface Order {
  orderId: string;
  userId: string;
  items: CartItem[];
  total: number;
  status: OrderStatus;
  createdAt: string; // ISO timestamp
}
