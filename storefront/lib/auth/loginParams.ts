/**
 * Plain-login authorization parameters: audience-less, no gated or status
 * scope, so a plain login can never request a gated audience or start a
 * Persona inquiry (criterion C). Pure constant, kept out of lib/auth0.ts
 * so it is testable without the SDK.
 */
export const LOGIN_AUTHORIZATION_PARAMETERS = {
  scope: "openid profile email offline_access",
} as const;
