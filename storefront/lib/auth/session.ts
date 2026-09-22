/**
 * storefront/lib/auth/session.ts
 *
 * *** NOT lib/store *** — this file imports the Auth0 Next.js SDK (via
 * lib/auth0.ts), which itself reaches into Next.js request/cookie APIs.
 * lib/store/* must never import this module or the SDK directly — see
 * docs/solutionArchitecture.md Principle 1. It exists purely as a thin,
 * clearly-marked seam that Next.js API routes/server components call to
 * resolve "who is the authenticated user" without embedding SDK calls
 * directly in every route.
 *
 * resolveUserId() returns the Auth0 `sub` claim from the current session,
 * byte-for-byte, case-sensitive, unmodified — per
 * docs/slice1a-design-note.md's "Consistent user identification across
 * channels" decision, this exact string is what lib/store's carts.ts and
 * orders.ts key on, and what a future Slice 3c MCP bearer token's `sub`
 * claim must match for the same account. Only one Auth0 connection
 * (Username-Password-Authentication) is enabled for this Slice 1b client
 * (see auth0Tenant/database-connections/), so there is currently no
 * cross-connection identity-linking concern to resolve — this becomes
 * relevant again only if/when a second connection (e.g. a social IdP) is
 * enabled in a later slice.
 */

import { auth0 } from "@/lib/auth0";
import { hasAtLeast16PlusEstimated, type DecodedAccessTokenClaims } from "@/lib/auth/osaClaims";

/**
 * Resolves the current request's authenticated userId (the Auth0 `sub`
 * claim), or null if there is no session.
 */
export async function resolveUserId(): Promise<string | null> {
  const session = await auth0.getSession();
  const sub = session?.user?.sub;
  return typeof sub === "string" && sub.trim() !== "" ? sub : null;
}

/**
 * The Community Lounge API audience/scopes, per
 * docs/slice2a-design-note.md Decision 6 and Decision 1. This is the only
 * access-token audience the `/community` guard requests.
 */
const COMMUNITY_LOUNGE_AUDIENCE = "https://api.kitsunekollective.demo/community-lounge";
const COMMUNITY_LOUNGE_SCOPE = "read:community_lounge write:community_lounge";

/**
 * Decodes a JWT's payload (base64url, middle segment) WITHOUT verifying
 * its signature. This is safe here specifically because the token was
 * just returned by `auth0.getAccessToken(...)` from this server's own
 * validated session — we are reading claims off a token we ourselves
 * obtained from Auth0 over an authenticated channel, not accepting an
 * externally-supplied token that needs signature verification. Returns
 * null if the value isn't a 3-segment JWT (e.g. an opaque access token —
 * see resolveCommunityVerification's doc comment on that failure mode).
 */
function decodeJwtPayloadUnverified(token: string): DecodedAccessTokenClaims | null {
  const parts = token.split(".");
  if (parts.length !== 3) {
    return null;
  }
  try {
    const base64url = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const json = Buffer.from(base64url, "base64").toString("utf8");
    const parsed = JSON.parse(json);
    return typeof parsed === "object" && parsed !== null ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * The `/community` route guard's verification outcome, per
 * docs/slice2a-design-note.md ("Implications for Slice 2a-ii
 * Implementation").
 *   - "unauthenticated": no session at all.
 *   - "insufficient": session exists, but the Community Lounge API access
 *     token does not carry `osa/claims.16plus_estimated` (or higher).
 *   - "verified": session exists and holds at least 16+ estimated.
 */
export type CommunityVerificationStatus = "unauthenticated" | "insufficient" | "verified";

/**
 * Resolves the current request's Community Lounge access for the
 * `/community` route guard, per docs/slice2a-design-note.md Decision 6
 * ("Where the OSA claims attach") and Principle 4 of
 * docs/solutionArchitecture.md (verification/claims hierarchy).
 *
 * Acquires an access token scoped to the Community Lounge API audience via
 * `auth0.getAccessToken({ audience, scope })` (confirmed present on the
 * installed @auth0/nextjs-auth0 v4.29.0 Auth0Client — see
 * node_modules/@auth0/nextjs-auth0/dist/types/index.d.ts's
 * `GetAccessTokenOptions`), then decodes its payload to check the
 * namespaced `osa/claims` claim.
 *
 * OPEN QUESTION, DELIBERATELY NOT RESOLVED HERE (per this project's
 * verify-before-trusting discipline — do not guess at unverified SDK/tenant
 * behavior): the real Auth0 tenant's Community Lounge API and Post-Login
 * Action are not yet configured (docs/slice2a-auth0-dashboard-setup.md is
 * still in progress as of this writing). It is not yet verified against a
 * real tenant:
 *   - exactly how `getAccessToken` surfaces a failure when the requested
 *     audience isn't registered yet (throws vs. returns a token for a
 *     different/default audience vs. returns an opaque non-JWT token);
 *   - whether an authenticated user with NO OSA claims at all (never
 *     stepped up) gets a token missing the `osa/claims` claim entirely, or
 *     an error instead.
 * This function is written to fail closed for every case it cannot
 * positively confirm as "verified" — any thrown error, any non-JWT
 * (opaque) token, or a JWT missing/false `osa/claims.16plus_estimated`
 * (and higher) all resolve to "insufficient", never "verified". This
 * fail-closed behavior should be re-verified against the real tenant
 * once Slice 2a-i dashboard setup is complete, per Decision 6's own
 * "verify against an actual issued token" caveat
 * (docs/slice2a-auth0-dashboard-setup.md Step 5).
 */
export async function resolveCommunityVerification(): Promise<CommunityVerificationStatus> {
  const userId = await resolveUserId();
  if (userId === null) {
    return "unauthenticated";
  }

  try {
    const { token } = await auth0.getAccessToken({
      audience: COMMUNITY_LOUNGE_AUDIENCE,
      scope: COMMUNITY_LOUNGE_SCOPE,
    });
    const claims = decodeJwtPayloadUnverified(token);
    return hasAtLeast16PlusEstimated(claims) ? "verified" : "insufficient";
  } catch {
    // Fail closed — see this function's doc comment on the open question
    // around exactly how getAccessToken fails once/if the Community
    // Lounge API audience isn't registered in the real tenant yet.
    return "insufficient";
  }
}

/**
 * Convenience helper for routes/pages that require a logged-in user (e.g.
 * checkout). Throws a well-defined error if there is no session; callers
 * catch this and map it to a 401 HTTP response.
 */
export class UnauthenticatedError extends Error {
  constructor() {
    super("No authenticated session.");
    this.name = "UnauthenticatedError";
  }
}

export async function requireUserId(): Promise<string> {
  const userId = await resolveUserId();
  if (userId === null) {
    throw new UnauthenticatedError();
  }
  return userId;
}
