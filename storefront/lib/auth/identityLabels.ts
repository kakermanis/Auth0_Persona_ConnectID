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

export const CAPTION_INFORMATIONAL =
  "This panel is informational. Each page decides access from its own token. It shows only your own details and is not shared.";
export const CAPTION_CACHED =
  "Shows the most recent cached token, as of last refresh.";
export const RETENTION_NOTE =
  "Shown from your own session. We keep only the result, the method you chose, the provider and the date; the provider destroys the documents or images you submitted (s 63F(3)(a)).";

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
