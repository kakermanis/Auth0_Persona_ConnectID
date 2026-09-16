/**
 * POST /api/checkout — thin adapter over lib/store/orders.ts#createOrder.
 *
 * Per docs/slice1a-design-note.md ("Checkout / Cart"): this route does NOT
 * accept or trust a client-supplied cart/line-items payload. It resolves
 * the authenticated session to a userId (lib/auth/session.ts) and calls
 * createOrder(userId) — createOrder reads and clears the user's
 * server-side persisted cart internally. There is no `cartItems` request
 * body param; if a client sends one, it is ignored.
 */

import { NextResponse } from "next/server";
import { createOrder, EmptyCartError } from "@/lib/store/orders";
import { resolveUserId } from "@/lib/auth/session";

export async function POST() {
  const userId = await resolveUserId();
  if (userId === null) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const order = createOrder(userId);
    return NextResponse.json({ order }, { status: 201 });
  } catch (err) {
    if (err instanceof EmptyCartError) {
      return NextResponse.json({ error: "Your cart is empty." }, { status: 400 });
    }
    throw err;
  }
}
