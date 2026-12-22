/**
 * GET /api/identity
 *
 * Identity Inspector data (docs/implementation/slice2a-design-note.md Decision 8,
 * docs/solutionArchitecture.md Principle 11). Session required; CACHED-ONLY
 * (reads tokens already in the session, never refreshes); informational,
 * never decides anything. The body is the allowlist projection from
 * lib/auth/identityProjection.ts; no token string ever leaves the server.
 * Same behaviour in every deployment (no NODE_ENV branch).
 */
import { NextResponse } from "next/server";
import { readCachedAudienceTokens, readCachedOsaRecord } from "@/lib/auth/session";
import { projectIdentity, type AudienceInput } from "@/lib/auth/identityProjection";
import { listInspectedAudiences } from "@/lib/auth/identityAudiences";

const HEADERS = {
  "Cache-Control": "no-store",
  Vary: "Cookie",
};

export async function GET() {
  try {
    console.log("[debug] api/identity: request");
    const audiences = listInspectedAudiences({ VAULT_MIN_LEVEL: process.env.VAULT_MIN_LEVEL });
    const tokens = await readCachedAudienceTokens(audiences.map((entry) => entry.audience));
    if (tokens === null) {
      console.log("[debug] api/identity: 401 unauthenticated");
      return new NextResponse(null, { status: 401, headers: HEADERS });
    }
    const inputs: AudienceInput[] = audiences.map((entry) => {
      let candidates = tokens.get(entry.audience) ?? [];
      if (!entry.configured) {
        candidates = [];
      }
      return { name: entry.name, audience: entry.audience, candidates };
    });
    const osaRecord = await readCachedOsaRecord();
    const body = projectIdentity(inputs, Math.floor(Date.now() / 1000), osaRecord);
    console.log(`[debug] api/identity: 200 statuses=${body.tokens.map((a) => a.status).join(",")} identity=${body.identity !== null} verifications=${body.verifications.length}`);
    return NextResponse.json(body, { status: 200, headers: HEADERS });
  } catch (error) {
    console.log(`[debug] api/identity: 500 error=${error instanceof Error ? error.name : "unknown"}`);
    return NextResponse.json({ error: "unavailable" }, { status: 500, headers: HEADERS });
  }
}
