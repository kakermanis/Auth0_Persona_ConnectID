/**
 * storefront/lib/auth/gatedPage.ts
 *
 * Pure page selection and step-up href for gated routes (no Next.js / SDK
 * imports), per docs/implementation/slice2a-design-note.md Decision 2 ("Website states").
 *
 * Page (ii) (/age-check-not-confirmed) is deliberately NOT built until a
 * failing run has been observed (Open Question 6; compliance condition), so
 * a recorded `not_of_age` hint selects the same neutral retry page as
 * `inconclusive`. The hint is routing only, never a verification signal.
 */
import type { VerificationResult } from "@/lib/auth/session";
import type { GateConfig } from "@/lib/auth/verificationConfig";
import { tokenOptionsFor } from "@/lib/auth/gatedRefresh";
import { LOGIN_AUTHORIZATION_PARAMETERS } from "@/lib/auth/loginParams";

export type GatedPage = "content" | "interstitial" | "retry" | "unavailable";

function chooseGatedPage(result: VerificationResult): GatedPage {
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

export function selectGatedPage(result: VerificationResult): GatedPage {
  const page = chooseGatedPage(result);
  // DEBUG trail (remove before production): status and page only.
  console.log(`[debug] gatedPage: status=${result.status} page=${page}`);
  return page;
}

/**
 * The step-up login scope: the global login scopes plus exactly what the
 * guard's getAccessToken requests (gated + status scopes), from one shared
 * source. The SDK reuses the callback token only when the login scope
 * covers what getAccessToken later merges; any shortfall makes it discard
 * the token and refresh instead.
 */
function stepUpLoginScope(config: GateConfig): string {
  const globalScopes = LOGIN_AUTHORIZATION_PARAMETERS.scope.split(" ");
  const guardScopes = tokenOptionsFor(config).scope.split(" ");
  return [...globalScopes, ...guardScopes].join(" ");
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
    scope: stepUpLoginScope(config),
  });
  // DEBUG trail (remove before production): route only, no scope values.
  console.log(`[debug] gatedPage: step-up href built route=${config.route}`);
  return `/auth/login?${params.toString()}`;
}
