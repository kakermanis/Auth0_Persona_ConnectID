/**
 * storefront/lib/auth/identityAudiences.ts
 *
 * Pure (no SDK or Next.js imports) list of the two audiences the Identity
 * Inspector reads, in configured order, from resolveGateConfig. One home
 * for both GET /api/identity and GET /api/identity/tokens.
 */
import { resolveGateConfig } from "@/lib/auth/verificationConfig";

export interface InspectedAudience {
  name: "community" | "vault";
  audience: string;
  /** False when the audience's gate config is invalid; it is then reported not_loaded. */
  configured: boolean;
}

// The Vault audience does not depend on the minimum level, so any valid
// level yields its fixed audience for listing.
const AUDIENCE_LOOKUP_LEVEL = "18plus_estimated";

export function listInspectedAudiences(env: { VAULT_MIN_LEVEL?: string | undefined }): InspectedAudience[] {
  const community = resolveGateConfig("16plus", {});
  const vault = resolveGateConfig("18plus", env);
  const vaultLookup = resolveGateConfig("18plus", { VAULT_MIN_LEVEL: AUDIENCE_LOOKUP_LEVEL });
  if (!community.ok || !vaultLookup.ok) {
    throw new Error("gate registry unavailable");
  }
  return [
    { name: "community", audience: community.config.audience, configured: true },
    { name: "vault", audience: vaultLookup.config.audience, configured: vault.ok },
  ];
}
