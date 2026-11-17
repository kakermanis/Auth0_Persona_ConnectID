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
export const SIGNED_OUT_TEXT = "";
export const FRESHNESS_LINE = "Cached, as of last refresh";
export const CLAIMS_LABEL = "Claims";
export const VERIFICATION_RECORDS_LABEL = "Verification Records";
export const NO_RECORDS_TEXT = "No records";
export const RECORD_LABELS = {
  level: "Level:",
  method: "Method:",
  provider: "Provider:",
  types: "Verification type:",
  date: "Date:",
  inquiry: "Inquiry ID:",
} as const;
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
  "These are the decoded contents of your session tokens. Values inside them are used by this site to provide appropriate access.";
export const DECODED_NOTE_LAST_ATTEMPT =
  "A label such as 'not_of_age' only means an age check was not confirmed at the time. It says nothing about who you are or how old you are.";
export const DECODED_CAVEAT =
  "Decoded for display only. The signature is not checked here, so treat these values as what the token says, not as proof.";
export const DECODED_LOADING_TEXT = "Loading";
export const DECODED_ERROR_TEXT = "Could not load the decoded tokens.";
export const DECODED_EMPTY_TEXT = "No tokens are cached yet.";
export const COPY_DECODED_LABEL = "Copy decoded JSON";

// Demo Reset (concept demo only): clears the signed-in user's own age verification so it can be re-run.
export const DEMO_RESET_LABEL = "Demo Reset";
export const DEMO_RESET_BUTTONS = [
  { target: "16", text: "Clear 16" },
  { target: "18", text: "Clear 18" },
  { target: "all", text: "Clear All" },
] as const;
export const DEMO_RESET_ERRORS = {
  rate_limited: "Too many requests just now. Please wait a few seconds and try again.",
  not_configured: "Demo Reset is not set up on this server.",
  failed: "Could not clear. Please try again.",
} as const;
