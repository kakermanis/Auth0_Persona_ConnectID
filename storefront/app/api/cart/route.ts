/**
 * GET /api/cart — returns the calling session's own cart.
 * POST /api/cart — adds an item to the calling session's own cart.
 *
 * Structural defense-in-depth requirement (docs/solutionArchitecture.md
 * Principle 5, docs/implementation/slice1a-design-note.md "View and purchase share one
 * gate"): POST accepts ONLY a catalogItemId + quantity in the request
 * body. It does NOT accept a client-supplied price/name/anything else that
 * could stand in for the catalog record. The route resolves the item by
 * calling catalog.ts#getCatalogItem(id, assurance) itself — with a
 * server-constructed VerificationContext, never a client-supplied one —
 * and only if that lookup succeeds does it call carts.ts#addToCart with
 * the server's own copy of the item's name/price. There is deliberately
 * no code path that adds an item to a cart by id alone without that
 * lookup succeeding first, which is what makes "view and purchase share
 * one gate" hold structurally rather than by convention: an item id that
 * exists in catalog.json but is above the caller's VerificationContext
 * resolves to `undefined` from getCatalogItem and is rejected below,
 * exactly like a nonexistent id.
 *
 * userId is resolved solely from the session (lib/auth/session.ts) — never
 * from a request body/query param — so one authenticated user can never
 * read or mutate another user's cart by supplying a different userId.
 */

import { NextRequest, NextResponse } from "next/server";
import { getCatalogItem, findItemsForContext } from "@/lib/store/catalog";
import { addToCart, getCart } from "@/lib/store/carts";
import { buildVerificationContext } from "@/lib/auth/verificationContext";
import { resolveUserId } from "@/lib/auth/session";
import type { CartItem } from "@/lib/store/types";

export async function GET() {
  const userId = await resolveUserId();
  if (userId === null) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return NextResponse.json({ items: getCart(userId) });
}

interface AddToCartBody {
  catalogItemId?: unknown;
  quantity?: unknown;
}

export async function POST(request: NextRequest) {
  const userId = await resolveUserId();
  if (userId === null) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: AddToCartBody;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const catalogItemId = body.catalogItemId;
  if (typeof catalogItemId !== "string" || catalogItemId.trim() === "") {
    return NextResponse.json(
      { error: "catalogItemId (string) is required" },
      { status: 400 },
    );
  }

  const quantityRaw = body.quantity;
  const quantity =
    typeof quantityRaw === "number" && Number.isInteger(quantityRaw) && quantityRaw > 0
      ? quantityRaw
      : 1;

  // The one required gate: resolve the item through catalog.ts with a
  // server-built VerificationContext. No alternate path adds by id alone.
  const assurance = await buildVerificationContext(findItemsForContext([catalogItemId]));
  const catalogItem = getCatalogItem(catalogItemId, assurance);

  if (!catalogItem) {
    // Same response whether the id doesn't exist or is gated above the
    // caller's assurance — see getCatalogItem's doc comment.
    return NextResponse.json(
      { error: "Catalog item not found or not available to you" },
      { status: 404 },
    );
  }

  const cartItem: CartItem = {
    catalogItemId: catalogItem.id,
    name: catalogItem.name,
    price: catalogItem.price,
    quantity,
    addedAt: new Date().toISOString(),
    // Display-only snapshots for the cart and payment views; never proof of
    // eligibility (createOrder re-checks every line).
    minVerification: catalogItem.minVerification,
    rating: catalogItem.rating,
    contentAdvisory: catalogItem.contentAdvisory,
  };

  const updatedCart = addToCart(userId, cartItem);

  return NextResponse.json({ items: updatedCart }, { status: 201 });
}
