/**
 * storefront/lib/auth0.ts
 *
 * Auth0 Next.js SDK (@auth0/nextjs-auth0 v4) client instance — the single
 * source of session/token handling for the storefront.
 *
 * Scope note (Slice 1b, per docs/buildPlan.md and
 * docs/slice1a-design-note.md): this configures ONLY basic login/sign-up
 * (Regular Web Application, Authorization Code + PKCE against Universal
 * Login). No `authorizationParameters.audience`/custom scopes, no ACR/AMR
 * handling, no Persona/ConnectID — that begins in Slice 2+ once
 * oauth-oidc-jwt-specialist defines the step-up claim contract.
 *
 * This file itself imports Next.js-specific APIs (via the SDK), so it is
 * deliberately OUTSIDE storefront/lib/store/ — see
 * docs/solutionArchitecture.md Principle 1. Only lib/auth/session.ts should
 * import this module; lib/store/* must never import it directly.
 */

import { Auth0Client } from "@auth0/nextjs-auth0/server";

export const auth0 = new Auth0Client({
  domain: process.env.AUTH0_DOMAIN!,
  clientId: process.env.AUTH0_CLIENT_ID!,
  clientSecret: process.env.AUTH0_CLIENT_SECRET!,
  secret: process.env.AUTH0_SECRET!,
  appBaseUrl: process.env.APP_BASE_URL!,
});
