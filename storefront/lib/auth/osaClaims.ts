/**
 * storefront/lib/auth/osaClaims.ts
 *
 * *** NOT lib/store *** — this module is the caller-side seam for reading
 * the namespaced OSA assurance claims off a decoded access-token payload.
 * Per docs/slice2a-design-note.md (Decision 1 and Decision 6) and
 * docs/solutionArchitecture.md (Principle 4, Principle 8):
 *
 *   - `acr`/`amr` are Auth0-reserved claim names and are NEVER set literally
 *     on any token in this project. The real ACR/AMR-equivalent data lives
 *     under namespaced custom claims (`OSA_ACR_CLAIM`, `OSA_AMR_CLAIM`
 *     below), and only on the ACCESS TOKEN for the relevant audience —
 *     never the ID token.
 *   - The `osa/claims` namespaced claim is the token-level mirror of the
 *     three independent `app_metadata` booleans (`16plus_estimated`,
 *     `16plus_verified`, `18plus_verified`) and is the most direct way to
 *     answer "does this caller hold at least this assurance level" without
 *     parsing/comparing ACR URN strings — this module gates on that object,
 *     per Principle 4's one-directional hierarchy
 *     (18plus_verified ⇒ 16plus_verified ⇒ 16plus_estimated).
 *
 * Pure parsing/decision logic only — no Next.js imports, no Auth0 SDK
 * calls. Callers (e.g. lib/auth/session.ts) are responsible for obtaining
 * the actual access token and decoding its payload into a plain object
 * before calling functions here.
 */

/** Namespaced OSA claim names, per slice2a-design-note.md Decision 1. */
export const OSA_ACR_CLAIM = "https://claims.kitsunekollective.demo/osa/acr";
export const OSA_AMR_CLAIM = "https://claims.kitsunekollective.demo/osa/amr";
export const OSA_CLAIMS_CLAIM = "https://claims.kitsunekollective.demo/osa/claims";
export const OSA_VERIFICATION_CLAIM = "https://claims.kitsunekollective.demo/osa/verification";

/** ACR URN for the 16+ estimated tier (facial-liveness), per Decision 1. */
export const ACR_16PLUS_ESTIMATED =
  "urn:kitsunekollective:au:osa:2021:part4a:16plus:estimated";

/**
 * The three independent OSA assurance booleans, mirrored onto the access
 * token's `osa/claims` namespaced claim from `app_metadata` at Post-Login
 * issuance time (Decision 1). Slice 2a only ever populates
 * `16plus_estimated`; `16plus_verified`/`18plus_verified` are structurally
 * present (per PRD §4.2) but not yet triggered by any flow.
 */
export interface OsaClaimsRecord {
  "16plus_estimated"?: boolean;
  "16plus_verified"?: boolean;
  "18plus_verified"?: boolean;
}

/**
 * The subset of a decoded access-token payload this module reads. Callers
 * pass whatever they decoded; unknown/extra fields are ignored.
 */
export interface DecodedAccessTokenClaims {
  [OSA_ACR_CLAIM]?: unknown;
  [OSA_AMR_CLAIM]?: unknown;
  [OSA_CLAIMS_CLAIM]?: unknown;
  [OSA_VERIFICATION_CLAIM]?: unknown;
  [key: string]: unknown;
}

/**
 * Type guard narrowing an arbitrary decoded claim value into an
 * OsaClaimsRecord, tolerating a missing/malformed claim (e.g. an audience
 * that was never granted the claim at all) by treating it as "no claims
 * held" rather than throwing.
 */
function toOsaClaimsRecord(value: unknown): OsaClaimsRecord {
  if (typeof value !== "object" || value === null) {
    return {};
  }
  const record = value as Record<string, unknown>;
  return {
    "16plus_estimated": record["16plus_estimated"] === true,
    "16plus_verified": record["16plus_verified"] === true,
    "18plus_verified": record["18plus_verified"] === true,
  };
}

/**
 * Resolves whether a decoded access-token payload holds at least the 16+
 * estimated tier (or a higher tier per Principle 4's one-directional
 * hierarchy: 18plus_verified ⇒ 16plus_verified ⇒ 16plus_estimated).
 *
 * Gates on the `osa/claims` namespaced claim's booleans directly, rather
 * than string-comparing the `osa/acr` URN, per this module's header note.
 * A missing/malformed claims object (e.g. no session, or an access token
 * for an audience that was never granted OSA claims) resolves to `false` —
 * secure-by-default, consistent with the rest of this project's
 * verification-hierarchy handling (docs/solutionArchitecture.md
 * Principle 4).
 */
export function hasAtLeast16PlusEstimated(claims: DecodedAccessTokenClaims | null | undefined): boolean {
  if (!claims) {
    return false;
  }
  const osaClaims = toOsaClaimsRecord(claims[OSA_CLAIMS_CLAIM]);
  return (
    osaClaims["16plus_estimated"] === true ||
    osaClaims["16plus_verified"] === true ||
    osaClaims["18plus_verified"] === true
  );
}
