/**
 * storefront/lib/auth/tokenSelection.ts
 *
 * Pure (no SDK or Next.js imports) shared per-audience candidate selector
 * and display-only payload decoder. Used by BOTH the Identity Inspector
 * projection and the Decoded Tokens route, so the decoded token and the
 * claims shown for it can never come from different cache entries
 * (docs/implementation/slice2a-design-note.md Decision 8). Display only: never a gate
 * input, and the payload is decoded without verifying the signature.
 */
import type { DecodedAccessTokenClaims } from "@/lib/auth/osaClaims";

/** One cached token for an audience (session.accessTokens[] or tokenSet). */
export interface CachedToken {
  token: string;
  expiresAt: number;
}

export interface SelectedToken {
  token: string;
  payload: DecodedAccessTokenClaims;
  /** null when the token's iat is missing or not a finite number. */
  iat: number | null;
  exp: number;
  expiresAt: number;
}

export function decodePayload(token: string): DecodedAccessTokenClaims | null {
  const parts = token.split(".");
  if (parts.length !== 3) {
    return null;
  }
  try {
    const base64url = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const json = Buffer.from(base64url, "base64").toString("utf8");
    const parsed = JSON.parse(json);
    if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function finiteNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  return null;
}

function decodeCandidate(candidate: CachedToken): SelectedToken | null {
  const payload = decodePayload(candidate.token);
  if (payload === null) {
    return null;
  }
  const exp = finiteNumber(payload.exp);
  if (exp === null) {
    return null;
  }
  return {
    token: candidate.token,
    payload,
    iat: finiteNumber(payload.iat),
    exp,
    expiresAt: candidate.expiresAt,
  };
}

/** Greatest expiresAt wins; ties break on the greater decoded iat. */
function isBetter(candidate: SelectedToken, best: SelectedToken): boolean {
  if (candidate.expiresAt !== best.expiresAt) {
    return candidate.expiresAt > best.expiresAt;
  }
  return (candidate.iat ?? 0) > (best.iat ?? 0);
}

/** Picks one decodable candidate deterministically (never first-match), or null. */
export function pickBestCandidate(candidates: CachedToken[]): SelectedToken | null {
  let best: SelectedToken | null = null;
  for (const candidate of candidates) {
    const decoded = decodeCandidate(candidate);
    if (decoded !== null && (best === null || isBetter(decoded, best))) {
      best = decoded;
    }
  }
  return best;
}
