/**
 * storefront/lib/auth/identityLabels.ts
 *
 * Pure display wording for the Identity Inspector (no SDK or Next.js
 * imports). ONE home for the user-facing text so wording changes in one
 * place. The raw last_attempt enum strings stay in the API body only and
 * are never rendered; an unrecognised value is never echoed
 * (osa-compliance-specialist conditions (a), (c), (d)).
 */

export const NOTHING_LOADED_TEXT =
  "Nothing loaded yet. Details appear here after you visit an area that uses them.";
export const FRESHNESS_LINE = "Cached, as of last refresh";
export const TECHNICAL_DETAILS_LABEL = "Technical details";
export const TOKEN_DETAILS_LABEL = "Token details";
export const EXPIRED_LABEL = "expired";

const AREA_NAMES = { community: "community", vault: "vault" } as const;

/** Last-attempt row label; names the source area so it never reads as account-wide. */
export function lastAttemptRowLabel(source: unknown): string {
  if (source === "vault" || source === "community") {
    return `Last age check attempt (for the ${AREA_NAMES[source]} area)`;
  }
  return "Last age check attempt";
}
export const LAST_ATTEMPT_NOTE =
  "Used only to route you back to the right page. It does not decide access.";

export const RECORD_LABELS = {
  level: "Age Level:",
  method: "Method:",
  provider: "Provider:",
  date: "Date:",
} as const;

/** Readable yes/no level for a verification record; never a numeric age or band. */
export function describeRecordLevel(level: unknown): string {
  switch (level) {
    case "16plus_estimated":
      return "16+ estimated";
    case "16plus_verified":
      return "16+ verified";
    case "18plus_estimated":
      return "18+ estimated";
    case "18plus_verified":
      return "18+ verified";
    default:
      return "unrecognised level";
  }
}

export const AUD_LABEL = "aud";
export const SCOPE_LABEL = "scope";

const COULD_NOT_COMPLETE = "Age check could not be completed";

/** Closed mapping; any other value gets the neutral wording. */
export function describeLastAttemptOutcome(outcome: unknown): string {
  if (outcome === "not_of_age") {
    return "Age check not confirmed";
  }
  return COULD_NOT_COMPLETE;
}

export function describeAttemptedThreshold(threshold: unknown): string {
  if (threshold === "18plus") {
    return "Check attempted: 18+";
  }
  if (threshold === "16plus") {
    return "Check attempted: 16+";
  }
  return "Check attempted";
}

export function describeClaimHeld(held: boolean): string {
  if (held) {
    return "Held";
  }
  return "Not held";
}

export const DECODED_TOKENS_LABEL = "Decoded Tokens";
export const DECODED_HEADER_LINE = "Cached token, as of last refresh";
export const DECODED_NOTE =
  "These are the decoded contents of your own session tokens. Values inside them are technical labels used by this site to route you to the right page. They are not statements about you, and they do not decide what you can see.";
export const DECODED_NOTE_LAST_ATTEMPT =
  "A label such as 'not_of_age' only means an age check was not confirmed at the time. It says nothing about who you are or how old you are.";
export const DECODED_CAVEAT =
  "Decoded for display only. The signature is not checked here, so treat these values as what the token says, not as proof.";
export const DECODED_LOADING_TEXT = "Loading";
export const DECODED_ERROR_TEXT = "Could not load the decoded tokens.";
export const DECODED_EMPTY_TEXT = "No tokens are cached yet.";
export const COPY_DECODED_LABEL = "Copy decoded JSON";
