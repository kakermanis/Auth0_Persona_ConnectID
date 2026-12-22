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
 * docs/implementation/slice1a-design-note.md's "Consistent user identification across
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
import {
  hasLevelClaim,
  readLastAttemptOutcome,
  type DecodedAccessTokenClaims,
  type LastAttemptOutcome,
} from "@/lib/auth/osaClaims";
import { OSA_RECORD_CLAIM } from "@/lib/auth/osaRecord";
import { tokenOptionsFor } from "@/lib/auth/gatedRefresh";
import { resolveGateConfig, type Threshold } from "@/lib/auth/verificationConfig";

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
 * Decodes a JWT's payload (base64url, middle segment) WITHOUT verifying
 * its signature. DEFERRED, ACCEPTED GAP (docs/implementation/slice2a-design-note.md
 * criterion F): the token was just returned by `auth0.getAccessToken(...)`
 * from this server's own validated session, so we read claims off a token
 * we ourselves obtained from Auth0, not an externally supplied one.
 * Signature verification becomes mandatory before any API or MCP endpoint
 * accepts a bearer token. Returns null for anything that is not a JWT with
 * a JSON-object payload (e.g. an opaque access token).
 */
export function decodeJwtPayloadUnverified(token: string): DecodedAccessTokenClaims | null {
  const parts = token.split(".");
  if (parts.length !== 3) {
    return null;
  }
  try {
    const base64url = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const json = Buffer.from(base64url, "base64").toString("utf8");
    const parsed = JSON.parse(json);
    return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * CACHED-ONLY read of the audience tokens already held in the session
 * cookie, for the Identity Inspector (docs/implementation/slice2a-design-note.md Decision
 * 8). Uses auth0.getSession() (cookie decrypt, no network). It NEVER calls
 * getAccessToken: no refresh, no Action run, no cookie write.
 *
 * The SDK can hold several entries per audience (it dedupes on audience
 * plus requested scope), so this returns EVERY candidate for each listed
 * audience (session.accessTokens[] entries and session.tokenSet); the
 * caller picks deterministically. Returns null when there is no session.
 */
export async function readCachedAudienceTokens(
  audiences: string[],
): Promise<Map<string, { token: string; expiresAt: number }[]> | null> {
  const session = await auth0.getSession();
  if (!session) {
    console.log("[debug] readCachedAudienceTokens: no session");
    return null;
  }
  const candidates: { audience?: string; accessToken: string; expiresAt: number }[] = [];
  if (Array.isArray(session.accessTokens)) {
    candidates.push(...session.accessTokens);
  }
  if (session.tokenSet) {
    candidates.push(session.tokenSet);
  }
  const byAudience = new Map<string, { token: string; expiresAt: number }[]>();
  for (const candidate of candidates) {
    if (typeof candidate.audience !== "string" || !audiences.includes(candidate.audience)) {
      continue;
    }
    const list = byAudience.get(candidate.audience) ?? [];
    list.push({ token: candidate.accessToken, expiresAt: candidate.expiresAt });
    byAudience.set(candidate.audience, list);
  }
  console.log(`[debug] readCachedAudienceTokens: audiences with cached tokens=${byAudience.size}`);
  return byAudience;
}

/**
 * CACHED-ONLY read of the verification records the Action put on the ID
 * token and the beforeSessionSaved hook kept in session.user, for the
 * Identity Inspector. Uses auth0.getSession() only (no network, never
 * getAccessToken). Returns the raw value for the pure projection to guard,
 * or undefined when there is no session or no record. Display only: this
 * is NOT a gate input and no guard may call it.
 */
export async function readCachedOsaRecord(): Promise<unknown> {
  const session = await auth0.getSession();
  if (!session) {
    return undefined;
  }
  const record = session.user[OSA_RECORD_CLAIM];
  console.log(`[debug] readCachedOsaRecord: present=${record !== undefined}`);
  return record;
}

/**
 * Guard outcome for a gated route (docs/implementation/slice2a-design-note.md Decision 2):
 *   - "unauthenticated": no session; the page renders the same page (i)
 *     flow (login first, via the SDK /auth/login).
 *   - "unverified": session, but the audience token does not prove the
 *     required level. Missing and false claims are identical. `lastAttempt`
 *     is the osa/last_attempt routing hint for this threshold (which
 *     unverified page to show) and NEVER a verification signal.
 *   - "verified": aud + scope + osa/claims[required level] all hold.
 *   - "config_error": the level requirement is misconfigured (e.g.
 *     VAULT_MIN_LEVEL missing/invalid). Fails closed: deny for everyone,
 *     no Persona/login redirect offered.
 */
export type VerificationResult =
  | { status: "unauthenticated" }
  | { status: "unverified"; lastAttempt: LastAttemptOutcome | null }
  | { status: "verified" }
  | { status: "config_error" };

function audienceMatches(aud: unknown, audience: string): boolean {
  if (typeof aud === "string") return aud === audience;
  return Array.isArray(aud) && aud.includes(audience);
}

function scopeContains(scope: unknown, required: string[]): boolean {
  if (typeof scope !== "string") return false;
  const granted = scope.split(" ");
  return required.every((s) => granted.includes(s));
}

/**
 * Level-parameterised guard for gated routes (/community = "16plus",
 * /vault = "18plus", the latter's level from VAULT_MIN_LEVEL config).
 *
 * Lazily calls `auth0.getAccessToken({ audience, scope })` with the
 * audience's gated scopes plus its status scope (the status scope means a
 * token is always obtainable and the Action always runs; the Action
 * withholds the gated scope from users who do not hold the level). The
 * client's authorizationParameters stay audience-less. Then decodes the
 * payload and checks aud + scope + osa/claims[requiredClaim] === true.
 *
 * Fails closed: any thrown error, opaque/malformed token, missing claim or
 * wrong audience/scope resolves to "unverified", never "verified".
 * Method claims (osa/ivm, osa/amr) and osa/last_attempt are never gate
 * inputs. The consumer does not re-derive the level hierarchy: the token
 * already carries the closure as four booleans.
 */
export async function resolveVerification(threshold: Threshold): Promise<VerificationResult> {
  const resolved = resolveGateConfig(threshold, { VAULT_MIN_LEVEL: process.env.VAULT_MIN_LEVEL });
  if (!resolved.ok) {
    // No user data in this log line (design note Decision 1).
    console.error(
      "Guard configuration error: VAULT_MIN_LEVEL is missing or not a recognised level name; access denied.",
    );
    return { status: "config_error" };
  }
  const config = resolved.config;

  // DEBUG trail (remove before production): outcomes and booleans only.
  console.log(`[debug] resolveVerification: entry threshold=${threshold}`);
  const userId = await resolveUserId();
  if (userId === null) {
    console.log("[debug] resolveVerification: outcome=unauthenticated");
    return { status: "unauthenticated" };
  }

  try {
    const { token } = await auth0.getAccessToken(tokenOptionsFor(config));
    const payload = decodeJwtPayloadUnverified(token);
    console.log(`[debug] resolveVerification: token decoded=${payload !== null}`);
    if (
      payload !== null &&
      audienceMatches(payload.aud, config.audience) &&
      scopeContains(payload.scope, config.gatedScopes) &&
      hasLevelClaim(payload, config.requiredClaim)
    ) {
      console.log("[debug] resolveVerification: claims=held outcome=verified");
      return { status: "verified" };
    }
    console.log("[debug] resolveVerification: claims=unmet outcome=unverified");
    return { status: "unverified", lastAttempt: readLastAttemptOutcome(payload, threshold) };
  } catch (error) {
    console.log(
      `[debug] resolveVerification: getAccessToken failed error=${error instanceof Error ? error.name : "unknown"} outcome=unverified`,
    );
    // Fail closed: token unobtainable (audience unregistered, MRRT policy
    // missing, etc.) is treated as "level not held".
    return { status: "unverified", lastAttempt: null };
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
