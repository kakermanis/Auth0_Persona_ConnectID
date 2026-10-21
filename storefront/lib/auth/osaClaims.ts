/**
 * storefront/lib/auth/osaClaims.ts
 *
 * *** NOT lib/store *** - caller-side seam for reading the namespaced OSA
 * claims off a decoded audience access-token payload. Per
 * docs/slice2a-design-note.md Decision 1 and docs/solutionArchitecture.md
 * Principles 4, 8, 9:
 *
 *   - `acr`/`amr` are Auth0-reserved and never set literally; the data lives
 *     under namespaced claims on the audience ACCESS TOKEN only.
 *   - `osa/claims` carries four booleans (16plus_estimated, 16plus_verified,
 *     18plus_estimated, 18plus_verified) that the Post-Login Action has
 *     already closed over the hierarchy. The consumer does NOT re-derive
 *     hierarchy: it reads exactly osa/claims[level] === true. Missing and
 *     false are identical (unverified).
 *   - `osa/last_attempt` is a routing hint (which unverified page to show),
 *     never a verification signal. Method claims (osa/ivm, osa/amr) and the
 *     provenance claims (osa/acr, osa/verification) are never gate inputs.
 *
 * Pure parsing only - no Next.js imports, no SDK calls.
 */

import type { LevelName, Threshold } from "@/lib/auth/verificationConfig";

/** Namespaced OSA claim names, per slice2a-design-note.md Decision 1. */
const NS = "https://claims.kitsunekollective.demo/osa/";
export const OSA_ACR_CLAIM = `${NS}acr`;
export const OSA_AMR_CLAIM = `${NS}amr`;
export const OSA_IVM_CLAIM = `${NS}ivm`;
export const OSA_CLAIMS_CLAIM = `${NS}claims`;
export const OSA_VERIFICATION_CLAIM = `${NS}verification`;
export const OSA_LAST_ATTEMPT_CLAIM = `${NS}last_attempt`;

/** A decoded access-token payload; unknown fields are ignored. */
export type DecodedAccessTokenClaims = Record<string, unknown>;

/**
 * True only if osa/claims is an object whose `level` entry is boolean true.
 * Anything else (missing payload, missing/malformed claim, false, truthy
 * non-boolean) is "not held". No hierarchy is applied here (Decision 1).
 */
export function hasLevelClaim(
  payload: DecodedAccessTokenClaims | null | undefined,
  level: LevelName,
): boolean {
  if (!payload) return false;
  const claims = payload[OSA_CLAIMS_CLAIM];
  if (typeof claims !== "object" || claims === null || Array.isArray(claims)) {
    return false;
  }
  return (claims as Record<string, unknown>)[level] === true;
}

export type LastAttemptOutcome = "not_of_age" | "inconclusive";

/**
 * Routing hint only: the recorded outcome for the requested threshold, or
 * null. Never a verification signal.
 */
export function readLastAttemptOutcome(
  payload: DecodedAccessTokenClaims | null | undefined,
  threshold: Threshold,
): LastAttemptOutcome | null {
  if (!payload) return null;
  const v = payload[OSA_LAST_ATTEMPT_CLAIM];
  if (typeof v !== "object" || v === null || Array.isArray(v)) return null;
  const { threshold: t, outcome } = v as Record<string, unknown>;
  if (t !== threshold) return null;
  return outcome === "not_of_age" || outcome === "inconclusive" ? outcome : null;
}
