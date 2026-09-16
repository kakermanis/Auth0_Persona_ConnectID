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
 * docs/slice1a-design-note.md's "Consistent user identification across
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
