/**
 * GET /api/identity
 *
 * Identity Inspector data (docs/slice2a-design-note.md Decision 8,
 * docs/solutionArchitecture.md Principle 11). Session required; CACHED-ONLY
 * (reads tokens already in the session, never refreshes); informational,
 * never decides anything. The body is the allowlist projection from
 * lib/auth/identityProjection.ts; no token string ever leaves the server.
 * Same behaviour in every deployment (no NODE_ENV branch).
 */
import { NextResponse } from "next/server";
import { readCachedAudienceTokens } from "@/lib/auth/session";
import { projectIdentity, type AudienceInput } from "@/lib/auth/identityProjection";
import { resolveGateConfig } from "@/lib/auth/verificationConfig";

const HEADERS = {
  "Cache-Control": "no-store",
  Vary: "Cookie",
};

// The Vault audience does not depend on the minimum level, so any valid
// level yields its fixed audience for listing.
const AUDIENCE_LOOKUP_LEVEL = "18plus_estimated";

interface AudienceSlot {
  input: AudienceInput;
  configured: boolean;
}

function buildSlots(): AudienceSlot[] {
  const community = resolveGateConfig("16plus", {});
  const vault = resolveGateConfig("18plus", { VAULT_MIN_LEVEL: process.env.VAULT_MIN_LEVEL });
  const vaultLookup = resolveGateConfig("18plus", { VAULT_MIN_LEVEL: AUDIENCE_LOOKUP_LEVEL });
  if (!community.ok || !vaultLookup.ok) {
    throw new Error("gate registry unavailable");
  }
  return [
    {
      input: { name: "community", audience: community.config.audience, candidates: [] },
      configured: true,
    },
    {
      input: { name: "vault", audience: vaultLookup.config.audience, candidates: [] },
      configured: vault.ok,
    },
  ];
}

export async function GET() {
  try {
    console.log("[debug] api/identity: request");
    const slots = buildSlots();
    const tokens = await readCachedAudienceTokens(slots.map((slot) => slot.input.audience));
    if (tokens === null) {
      console.log("[debug] api/identity: 401 unauthenticated");
      return new NextResponse(null, { status: 401, headers: HEADERS });
    }
    const inputs: AudienceInput[] = slots.map((slot) => {
      if (!slot.configured) {
        return { ...slot.input, candidates: [] };
      }
      return { ...slot.input, candidates: tokens.get(slot.input.audience) ?? [] };
    });
    const body = projectIdentity(inputs, Math.floor(Date.now() / 1000));
    console.log(`[debug] api/identity: 200 statuses=${body.tokens.map((a) => a.status).join(",")} identity=${body.identity !== null}`);
    return NextResponse.json(body, { status: 200, headers: HEADERS });
  } catch (error) {
    console.log(`[debug] api/identity: 500 error=${error instanceof Error ? error.name : "unknown"}`);
    return NextResponse.json({ error: "unavailable" }, { status: 500, headers: HEADERS });
  }
}
