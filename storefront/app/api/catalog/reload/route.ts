/**
 * POST /api/catalog/reload — triggers catalog.ts#reloadCatalog() without
 * restarting the server.
 *
 * Per docs/implementation/slice1a-design-note.md ("Minor items"): Next.js dev-mode HMR
 * does not watch catalog.json as a code module, so this endpoint is
 * functionally required for content edits to show up live. It must NOT be
 * a fully open, unauthenticated admin surface, so it is gated by:
 *
 *   1. Non-production gate: returns 404 whenever NODE_ENV === "production".
 *   2. Optional shared-secret header: if CATALOG_RELOAD_SECRET is set in
 *      the environment, the request must present it via the
 *      `x-catalog-reload-secret` header, or the request is rejected
 *      (401) without reloading. If CATALOG_RELOAD_SECRET is unset, the
 *      non-production gate alone is considered sufficient for a Slice 1b
 *      demo (per the design note: "non-production gate plus an OPTIONAL
 *      shared-secret header").
 */

import { NextRequest, NextResponse } from "next/server";
import { reloadCatalog } from "@/lib/store/catalog";

const SECRET_HEADER = "x-catalog-reload-secret";

export async function POST(request: NextRequest) {
  if (process.env.NODE_ENV === "production") {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const configuredSecret = process.env.CATALOG_RELOAD_SECRET;
  if (configuredSecret) {
    const providedSecret = request.headers.get(SECRET_HEADER);
    if (providedSecret !== configuredSecret) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  try {
    reloadCatalog();
  } catch (err) {
    // Per catalog.ts: a malformed file on disk does not clobber the
    // previously-good in-memory cache — surface the failure but note the
    // old data is still being served.
    return NextResponse.json(
      {
        error: "Reload failed; previous catalog data is still being served.",
        detail: (err as Error).message,
      },
      { status: 500 },
    );
  }

  return NextResponse.json({ status: "reloaded" });
}
