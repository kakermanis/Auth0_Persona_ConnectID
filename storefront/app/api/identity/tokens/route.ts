/**
 * GET /api/identity/tokens
 *
 * Decoded Tokens for the Identity Inspector: the documented exception to the
 * projection allowlist (docs/implementation/slice2a-design-note.md Decision 8). The SERVER
 * decodes the user's own cached audience ACCESS token and returns its payload
 * only, on an explicit click in the panel: never the token
 * string, never the signature, never the refresh or id token. Session
 * required; cached-only (never getAccessToken). Uses the same shared
 * candidate selector as the projection (lib/auth/tokenSelection.ts), so the
 * decoded payload and the claims shown above can never come from different
 * cache entries. Values are bounded and age-like claim names are withheld
 * (lib/auth/decodedToken.ts). Nothing but audience name and status is
 * logged. Same-origin GET only: no CORS headers. Display only, never a gate.
 */
import { NextResponse } from "next/server";
import { readCachedAudienceTokens } from "@/lib/auth/session";
import { listInspectedAudiences } from "@/lib/auth/identityAudiences";
import { pickBestCandidate } from "@/lib/auth/tokenSelection";
import { decodeTokenForDisplay } from "@/lib/auth/decodedToken";

const HEADERS = {
  "Cache-Control": "no-store",
  Vary: "Cookie",
};

interface DecodedTokenEntry {
  name: "community" | "vault";
  audience: string;
  status: "present" | "expired";
  payload: Record<string, unknown>;
}

export async function GET() {
  try {
    console.log("[debug] api/identity/tokens: request");
    const audiences = listInspectedAudiences({ VAULT_MIN_LEVEL: process.env.VAULT_MIN_LEVEL });
    const cached = await readCachedAudienceTokens(audiences.map((entry) => entry.audience));
    if (cached === null) {
      console.log("[debug] api/identity/tokens: 401 unauthenticated");
      return new NextResponse(null, { status: 401, headers: HEADERS });
    }
    const nowSeconds = Math.floor(Date.now() / 1000);
    const tokens: DecodedTokenEntry[] = [];
    for (const entry of audiences) {
      if (!entry.configured) {
        continue;
      }
      const best = pickBestCandidate(cached.get(entry.audience) ?? []);
      if (best === null) {
        continue;
      }
      const decoded = decodeTokenForDisplay(best.token);
      if (decoded === null) {
        console.log(`[debug] api/identity/tokens: audience=${entry.name} status=not_loaded`);
        continue;
      }
      let status: DecodedTokenEntry["status"] = "present";
      if (best.exp - nowSeconds <= 0) {
        status = "expired";
      }
      if (decoded.withheld.length > 0) {
        console.log(`[debug] api/identity/tokens: audience=${entry.name} withheld claim names=${decoded.withheld.join(",")}`);
      }
      tokens.push({ name: entry.name, audience: entry.audience, status, payload: decoded.payload });
      console.log(`[debug] api/identity/tokens: audience=${entry.name} status=${status}`);
    }
    return NextResponse.json({ tokens }, { status: 200, headers: HEADERS });
  } catch (error) {
    console.log(`[debug] api/identity/tokens: 500 error=${error instanceof Error ? error.name : "unknown"}`);
    return NextResponse.json({ error: "unavailable" }, { status: 500, headers: HEADERS });
  }
}
