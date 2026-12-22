/**
 * POST /api/checkout/confirm — thin adapter over lib/store/orders.ts#createOrder.
 *
 * Per docs/implementation/slice1a-design-note.md ("Checkout / Cart") and
 * docs/implementation/slice1_5-notes.md (Decision 2 — mock payment page / CIBA seam):
 * this route does NOT accept or trust a client-supplied cart/line-items
 * payload. It resolves the authenticated session to a userId
 * (lib/auth/session.ts) and calls createOrder(userId) — createOrder reads
 * and clears the user's server-side persisted cart internally. There is
 * no `cartItems` request body param; if a client sends one, it is
 * ignored.
 *
 * This is the SOLE caller of createOrder(userId) in the whole app, and is
 * only ever invoked from the mock payment page's explicit "Confirm
 * Payment" action (app/checkout/payment/page.tsx) — never directly from
 * the cart page. The old POST /api/checkout route (which called
 * createOrder directly from the cart page) has been retired; do not
 * recreate it or add any other path to createOrder, or the
 * cart -> payment -> confirm step boundary that stands in for a future
 * CIBA approval step is bypassed.
 */

import { NextResponse } from "next/server";
import { createOrder, EmptyCartError, OrderNotAllowedError } from "@/lib/store/orders";
import { buildVerificationContext } from "@/lib/auth/verificationContext";
import { resolveUserId } from "@/lib/auth/session";

export async function POST() {
  const userId = await resolveUserId();
  if (userId === null) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    // createOrder re-checks EVERY line with a fresh, server-built context.
    const order = await createOrder(userId, buildVerificationContext);
    return NextResponse.json({ order }, { status: 201 });
  } catch (err) {
    if (err instanceof EmptyCartError) {
      return NextResponse.json({ error: "Your cart is empty." }, { status: 400 });
    }
    if (err instanceof OrderNotAllowedError) {
      // Neutral refusal: no age, estimate, outcome or reason. /vault serves
      // the interstitial for anyone who needs to (re)check access.
      return NextResponse.json({ error: err.message, redirectTo: "/vault" }, { status: 403 });
    }
    throw err;
  }
}
