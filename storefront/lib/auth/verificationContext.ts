/**
 * storefront/lib/auth/verificationContext.ts
 *
 * *** NOT lib/store *** — this is the caller-side helper that constructs a
 * VerificationContext from the verification guard, per
 * docs/implementation/slice1a-design-note.md ("Catalog data"), docs/implementation/slice3b-design-note.md
 * Decision 3 and docs/solutionArchitecture.md Principle 5 (defense-in-depth):
 * the VerificationContext is built from what the guard
 * (lib/auth/session.ts#resolveVerification) says this session holds, and
 * NEVER from anything a client can supply (a query param, a request
 * header, a UI flag). Every Next.js route imports and calls this function
 * rather than hand-rolling its own tier logic.
 *
 * The only input is the catalog items the caller is about to look up. A
 * threshold is consulted only when one of those items needs it, so
 * ordinary traffic (no items, or Tier 0 items only) makes no token calls.
 * With no items the result is {} (Tier 0 only).
 *
 * The 16plus guard proves the Community level (16plus_estimated) and the
 * 18plus guard proves the configured Vault level (VAULT_MIN_LEVEL); each
 * maps to the matching tier here. Anything the guard cannot prove stays
 * out of the context (fail closed).
 */

import { resolveVerification } from "@/lib/auth/session";
import { resolveGateConfig, type Threshold } from "@/lib/auth/verificationConfig";
import type { CatalogItem, VerificationContext } from "@/lib/store/types";

function thresholdNeededBy(item: CatalogItem): Threshold | null {
  const label = item.minVerification;
  if (label === "none") {
    return null;
  }
  if (label === "16plus_estimated" || label === "16plus_verified") {
    return "16plus";
  }
  // 18plus labels, and a missing or unrecognised label (strictest check).
  return "18plus";
}

function neededThresholds(items: CatalogItem[]): Set<Threshold> {
  const needed = new Set<Threshold>();
  for (const item of items) {
    const threshold = thresholdNeededBy(item);
    if (threshold !== null) {
      needed.add(threshold);
    }
  }
  return needed;
}

async function tier2For(): Promise<VerificationContext["tier2"]> {
  const result = await resolveVerification("18plus");
  if (result.status !== "verified") {
    return undefined;
  }
  const config = resolveGateConfig("18plus", { VAULT_MIN_LEVEL: process.env.VAULT_MIN_LEVEL });
  if (!config.ok) {
    return undefined;
  }
  if (config.config.requiredClaim === "18plus_estimated" || config.config.requiredClaim === "18plus_verified") {
    return config.config.requiredClaim;
  }
  return undefined;
}

export async function buildVerificationContext(requested: CatalogItem[] = []): Promise<VerificationContext> {
  const needed = neededThresholds(requested);
  const context: VerificationContext = {};
  if (needed.has("16plus")) {
    const result = await resolveVerification("16plus");
    if (result.status === "verified") {
      context.tier1 = "16plus_estimated";
    }
  }
  if (needed.has("18plus")) {
    const tier2 = await tier2For();
    if (tier2 !== undefined) {
      context.tier2 = tier2;
    }
  }
  console.log(`[debug] verificationContext: items=${requested.length} thresholds=${needed.size} tier1=${context.tier1 !== undefined} tier2=${context.tier2 !== undefined}`);
  return context;
}
