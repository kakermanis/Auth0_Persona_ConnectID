/**
 * storefront/lib/auth0.ts
 *
 * Auth0 Next.js SDK (@auth0/nextjs-auth0 v4) client instance — the single
 * source of session/token handling for the storefront.
 *
 * Login is plain and audience-less: `authorizationParameters` requests only
 * `openid profile email offline_access` (offline_access so a refresh token
 * is issued; no `audience`, no gated or status scope). Plain login never
 * starts a Persona inquiry. Per-audience access tokens (Community, Vault)
 * are acquired lazily by the page guard via
 * `getAccessToken({ audience, scope })` over the Multi-Resource Refresh
 * Token (lib/auth/session.ts#resolveVerification); the age-verification
 * step-up is orchestrated by the Auth0 Post-Login Action and is entered
 * only from the SDK's /auth/login with a gated scope by user click
 * (docs/implementation/slice2a-design-note.md Decision 2; solutionArchitecture.md
 * Principles 8, 9).
 *
 * The beforeSessionSaved hook is a thin wrapper over lib/auth/osaRecord.ts (pure, tested).
 *
 * This file itself imports Next.js-specific APIs (via the SDK), so it is
 * deliberately OUTSIDE storefront/lib/store/ — see
 * docs/solutionArchitecture.md Principle 1. Only lib/auth/session.ts should
 * import this module; lib/store/* must never import it directly.
 */

import { Auth0Client, filterDefaultIdTokenClaims } from "@auth0/nextjs-auth0/server";
import { LOGIN_AUTHORIZATION_PARAMETERS } from "@/lib/auth/loginParams";
import { applyOsaRecord } from "@/lib/auth/osaRecord";

export const auth0 = new Auth0Client({
  domain: process.env.AUTH0_DOMAIN!,
  clientId: process.env.AUTH0_CLIENT_ID!,
  clientSecret: process.env.AUTH0_CLIENT_SECRET!,
  secret: process.env.AUTH0_SECRET!,
  appBaseUrl: process.env.APP_BASE_URL!,
  authorizationParameters: LOGIN_AUTHORIZATION_PARAMETERS,
  // Replaces the SDK's default ID-token filtering: default claims plus ONLY the bounded osa/record display claim,
  // kept when the incoming ID token (null on some refreshes) lacks it (docs/implementation/slice2a-design-note.md Decision 8).
  beforeSessionSaved: async (session, idToken) => applyOsaRecord(session, idToken, filterDefaultIdTokenClaims),
});
