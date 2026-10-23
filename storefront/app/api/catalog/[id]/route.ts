/**
 * GET /api/catalog/[id] — thin adapter over lib/store/catalog.ts#getCatalogItem.
 *
 * Constructs its own VerificationContext independently (does not trust any
 * client-supplied tier param), same as /api/catalog — see that route's
 * header comment for the rationale.
 */

import { NextResponse } from "next/server";
import { getCatalogItem, isVaultItem } from "@/lib/store/catalog";
import { buildVerificationContext } from "@/lib/auth/verificationContext";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const assurance = await buildVerificationContext();
  const item = getCatalogItem(id, assurance);

  // The public catalog API serves the STORE collection only: Vault items are
  // reachable through the guarded /vault pages and the cart path, never here.
  if (!item || isVaultItem(item)) {
    // Deliberately identical response whether the id doesn't exist or
    // exists but is gated above what `assurance` allows — see
    // getCatalogItem's doc comment in catalog.ts for why.
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  return NextResponse.json({ item });
}
