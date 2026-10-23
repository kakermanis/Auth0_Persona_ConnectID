/**
 * GET /api/catalog — thin adapter over lib/store/catalog.ts.
 *
 * Per PRD §5.3's defense-in-depth principle (see
 * docs/solutionArchitecture.md Principle 5): this route constructs its own
 * VerificationContext from session claims via buildVerificationContext() —
 * it does NOT read a tier/verification value from the query string or
 * request body, and it deliberately ignores any such parameter if one is
 * supplied, since the "route never trusts a caller-supplied tier" backstop
 * only holds if this route enforces it itself, not just catalog.ts.
 *
 * Optional `q` query param triggers a search instead of a full listing.
 */

import { NextRequest, NextResponse } from "next/server";
import { listCatalogItems, searchCatalog } from "@/lib/store/catalog";
import { buildVerificationContext } from "@/lib/auth/verificationContext";

export async function GET(request: NextRequest) {
  // Deliberately NOT reading any tier/verification-shaped param
  // (?maxTier=, ?minVerification=, etc.) from request.nextUrl.searchParams
  // here — see file header. The only query param this route honors is `q`,
  // a free-text search string with no bearing on tier filtering.
  const query = request.nextUrl.searchParams.get("q");
  const assurance = await buildVerificationContext();

  const items =
    query !== null && query.trim() !== ""
      ? searchCatalog(query, assurance)
      : listCatalogItems(assurance);

  return NextResponse.json({ items });
}
