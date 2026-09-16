/**
 * storefront/lib/auth/verificationContext.ts
 *
 * *** NOT lib/store *** — this is the caller-side helper that constructs a
 * VerificationContext from session/token claims, per
 * docs/slice1a-design-note.md ("Catalog data") and
 * docs/solutionArchitecture.md Principle 5 (defense-in-depth): the
 * VerificationContext is built from claims the caller actually holds, and
 * NEVER from anything a client can supply (a query param, a request
 * header, a UI flag). Every Next.js route below imports and calls this
 * function rather than hand-rolling its own tier logic.
 *
 * Slice 1b never has real age-verification claims (that starts Slice 2 —
 * see docs/buildPlan.md). This function therefore always returns `{}`
 * today, regardless of what the request looks like — there is nowhere in
 * this function's signature for a request/query object to even be passed
 * in, which structurally prevents a route from wiring a client-supplied
 * value into it by accident.
 *
 * TODO(oauth-oidc-jwt-specialist, Slice 2): extend this function to read
 * real ACR-derived claims (16plus_estimated / 16plus_verified /
 * 18plus_verified) from the resolved session/token and populate tier1/
 * tier2 accordingly. Per the design note, this should be a
 * signature-compatible extension, not a rewrite.
 */

import type { VerificationContext } from "@/lib/store/types";

export function buildVerificationContext(): VerificationContext {
  // Slice 1b: no age-verification claims exist yet. Always {}.
  return {};
}
