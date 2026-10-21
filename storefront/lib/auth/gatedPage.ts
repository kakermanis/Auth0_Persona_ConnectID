/**
 * storefront/lib/auth/gatedPage.ts
 *
 * Pure page selection and step-up href for gated routes (no Next.js / SDK
 * imports), per docs/slice2a-design-note.md Decision 2 ("Website states").
 *
 * Page (ii) (/age-check-not-confirmed) is deliberately NOT built until a
 * failing run has been observed (Open Question 6; compliance condition), so
 * a recorded `not_of_age` hint selects the same neutral retry page as
 * `inconclusive`. The hint is routing only, never a verification signal.
 */
import type { VerificationResult } from "@/lib/auth/session";
import type { GateConfig } from "@/lib/auth/verificationConfig";

export type GatedPage = "content" | "interstitial" | "retry" | "unavailable";

export function selectGatedPage(result: VerificationResult): GatedPage {
  switch (result.status) {
    case "verified":
      return "content";
    case "config_error":
      return "unavailable";
    case "unauthenticated":
      return "interstitial";
    case "unverified":
      return result.lastAttempt === null ? "interstitial" : "retry";
  }
}

/**
 * The only route to Auth0/Persona: the SDK's /auth/login with the audience,
 * the gated scopes and returnTo (Principle 6). Never sets `prompt` or
 * `acr_values`, and carries no outcome.
 */
export function buildStepUpLoginHref(config: GateConfig): string {
  const params = new URLSearchParams({
    returnTo: config.route,
    audience: config.audience,
    scope: ["openid", "profile", "offline_access", ...config.gatedScopes].join(" "),
  });
  return `/auth/login?${params.toString()}`;
}
