/**
 * storefront/lib/auth/verificationConfig.ts
 *
 * Pure per-level guard configuration registry (no Next.js / SDK imports),
 * per docs/implementation/slice2a-design-note.md Decision 1 ("Consumer check"),
 * Decision 3 (THRESHOLDS) and Decision 6 (audiences). Config-only extension:
 * a new threshold is a new registry entry, not a new code path.
 *
 * The 18+ requirement (`VAULT_MIN_LEVEL`) is config. If it is missing or not
 * one of the four level names, resolveGateConfig FAILS CLOSED (ok: false) so
 * the guard denies for everyone with no Persona redirect.
 */

export const LEVEL_NAMES = [
  "16plus_estimated",
  "16plus_verified",
  "18plus_estimated",
  "18plus_verified",
] as const;
export type LevelName = (typeof LEVEL_NAMES)[number];

/** Display default for a visitor with no session: all four levels not held. Never a gate input. */
export const NO_LEVELS_HELD: Readonly<Record<LevelName, boolean>> = {
  "16plus_estimated": false,
  "16plus_verified": false,
  "18plus_estimated": false,
  "18plus_verified": false,
};

export type Threshold = "16plus" | "18plus";

export interface GateConfig {
  threshold: Threshold;
  route: string;
  audience: string;
  statusScope: string;
  gatedScopes: string[];
  /** The single osa/claims boolean the resource requires. */
  requiredClaim: LevelName;
}

type GateConfigResult = { ok: true; config: GateConfig } | { ok: false };

export function isLevelName(value: unknown): value is LevelName {
  return typeof value === "string" && (LEVEL_NAMES as readonly string[]).includes(value);
}

export function resolveGateConfig(
  threshold: Threshold,
  env: { VAULT_MIN_LEVEL?: string | undefined },
): GateConfigResult {
  if (threshold === "16plus") {
    return {
      ok: true,
      config: {
        threshold,
        route: "/community",
        audience: "https://api.kitsunekollective.demo/community-lounge",
        statusScope: "status:community_lounge",
        gatedScopes: ["read:community_lounge", "write:community_lounge"],
        requiredClaim: "16plus_estimated",
      },
    };
  }
  const min = env.VAULT_MIN_LEVEL;
  if (!isLevelName(min)) {
    return { ok: false };
  }
  return {
    ok: true,
    config: {
      threshold,
      route: "/vault",
      audience: "https://api.kitsunekollective.demo/vault",
      statusScope: "status:collectors_vault",
      gatedScopes: ["access:collectors_vault"],
      requiredClaim: min,
    },
  };
}

/** Scope requested lazily by the guard: gated scopes plus the status scope. */
export function buildTokenRequestScope(config: GateConfig): string {
  return [...config.gatedScopes, config.statusScope].join(" ");
}
