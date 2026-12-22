/**
 * storefront/lib/auth/gatedRefresh.ts
 *
 * Pure (no Next.js / SDK imports) mapping from a request pathname to the
 * getAccessToken options for that gated route, per
 * docs/implementation/slice2a-design-note.md Decision 2 (end-to-end step 1).
 *
 * proxy.ts refreshes the audience token here, where cookies can be written,
 * and the page guard (session.ts#resolveVerification) then reads it from the
 * SDK cache. Both MUST pass identical { audience, scope }, otherwise the SDK
 * keys a second cache entry and the page refreshes again from a Server
 * Component. tokenOptionsFor is the single source for both callers.
 */
import {
  buildTokenRequestScope,
  resolveGateConfig,
  type GateConfig,
  type Threshold,
} from "@/lib/auth/verificationConfig";

export interface GatedTokenOptions {
  audience: string;
  scope: string;
}

const THRESHOLDS: Threshold[] = ["16plus", "18plus"];

export function tokenOptionsFor(config: GateConfig): GatedTokenOptions {
  return {
    audience: config.audience,
    scope: buildTokenRequestScope(config),
  };
}

function isUnderRoute(pathname: string, route: string): boolean {
  if (pathname === route) {
    return true;
  }
  return pathname.startsWith(route + "/");
}

/**
 * Returns the token options for a gated pathname, or null when the path is
 * not gated or its gate configuration is invalid (fails closed, never
 * throws).
 */
export function gatedRefreshFor(pathname: string): GatedTokenOptions | null {
  for (const threshold of THRESHOLDS) {
    const resolved = resolveGateConfig(threshold, {
      VAULT_MIN_LEVEL: process.env.VAULT_MIN_LEVEL,
    });
    if (resolved.ok && isUnderRoute(pathname, resolved.config.route)) {
      // DEBUG trail (remove before production): route and threshold only.
      console.log(`[debug] gated-refresh: path=${pathname} target=${resolved.config.threshold}`);
      return tokenOptionsFor(resolved.config);
    }
  }
  return null;
}
