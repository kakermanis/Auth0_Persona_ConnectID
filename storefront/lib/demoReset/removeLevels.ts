/**
 * storefront/lib/demoReset/removeLevels.ts
 *
 * DEMO ONLY. Pure edits for the "Demo Reset" panel section (no network, no
 * SDK, no Next.js). Works on the app_metadata.osa object the Post-Login
 * Action writes (docs/implementation/slice2a-design-note.md Decision 1):
 *   { verifications: [ { level, ... } ], last_attempts: { "16plus"?, "18plus"? } }
 * The Management API replaces a root app_metadata key wholesale, so these
 * helpers return the complete new osa value (or null to delete it).
 */
import { LEVEL_NAMES, type Threshold } from "@/lib/auth/verificationConfig";

export type ResetTarget = "16" | "18" | "all";

export function parseResetTarget(value: unknown): ResetTarget | null {
  if (value === "16" || value === "18" || value === "all") {
    return value;
  }
  return null;
}

export interface RemoveResult {
  /** The complete new osa value, or null when nothing is left. */
  osa: Record<string, unknown> | null;
  /** Number of verifications[] entries removed. */
  removed: number;
  /** False when there was nothing to remove (no PATCH needed). */
  changed: boolean;
}

export interface PatchPlan {
  /** Body for the Management API PATCH, or null to skip it. */
  patch: { app_metadata: { osa: Record<string, unknown> | null } } | null;
  /** Records removed, or null for "all" (not counted, no read needed). */
  removed: number | null;
}

function asPlain(value: unknown): Record<string, unknown> | null {
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

function levelsFor(threshold: Threshold): string[] {
  return LEVEL_NAMES.filter((level) => level.startsWith(`${threshold}_`));
}

function holdsRemovableLevel(entry: unknown, levels: string[]): boolean {
  const record = asPlain(entry);
  return record !== null && typeof record.level === "string" && levels.includes(record.level);
}

function isEmptyOsa(osa: Record<string, unknown>): boolean {
  const verifications = osa.verifications;
  const attempts = asPlain(osa.last_attempts);
  const hasRecords = Array.isArray(verifications) && verifications.length > 0;
  const hasAttempts = attempts !== null && Object.keys(attempts).length > 0;
  const hasOtherKeys = Object.keys(osa).some((key) => key !== "verifications" && key !== "last_attempts");
  return !hasRecords && !hasAttempts && !hasOtherKeys;
}

/** Drops the threshold's two level names from verifications[] and its last_attempts key; keeps everything else. */
export function removeLevels(osa: unknown, threshold: Threshold): RemoveResult {
  const current = asPlain(osa);
  if (current === null) {
    return { osa: null, removed: 0, changed: false };
  }
  const levels = levelsFor(threshold);
  const next: Record<string, unknown> = { ...current };

  let removed = 0;
  if (Array.isArray(current.verifications)) {
    const kept = current.verifications.filter((entry) => !holdsRemovableLevel(entry, levels));
    removed = current.verifications.length - kept.length;
    next.verifications = kept;
  }

  let attemptRemoved = false;
  const attempts = asPlain(current.last_attempts);
  if (attempts !== null && threshold in attempts) {
    const keptAttempts = { ...attempts };
    delete keptAttempts[threshold];
    next.last_attempts = keptAttempts;
    attemptRemoved = true;
  }

  const changed = removed > 0 || attemptRemoved;
  if (!changed) {
    return { osa: current, removed: 0, changed: false };
  }
  if (isEmptyOsa(next)) {
    return { osa: null, removed, changed: true };
  }
  return { osa: next, removed, changed: true };
}

/** Plans the single PATCH for a target. "all" needs no current record; 16/18 need it. */
export function buildPatch(target: ResetTarget, currentOsa: unknown): PatchPlan {
  if (target === "all") {
    return { patch: { app_metadata: { osa: null } }, removed: null };
  }
  const threshold: Threshold = target === "16" ? "16plus" : "18plus";
  const result = removeLevels(currentOsa, threshold);
  if (!result.changed) {
    return { patch: null, removed: 0 };
  }
  return { patch: { app_metadata: { osa: result.osa } }, removed: result.removed };
}
