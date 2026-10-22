/**
 * storefront/lib/auth/osaRecord.ts
 *
 * Pure (no SDK or Next.js imports) logic for the `osa/record` ID-token claim
 * (docs/slice2a-design-note.md Decisions 1 and 8). The Post-Login Action sets
 * the claim on the ID token; the beforeSessionSaved hook in lib/auth0.ts
 * copies ONLY this claim into session.user, bounded, and keeps the previous
 * value when the incoming ID token is null or lacks it.
 *
 * Display data only: no gate, guard or resource reads it (Principle 9). It
 * never carries an inquiry id, template id, attempt, outcome or an age.
 */

import { isLevelName } from "@/lib/auth/verificationConfig";

export const OSA_RECORD_CLAIM = "https://claims.kitsunekollective.demo/osa/record";

export interface OsaRecord {
  level: string;
  method: string;
  provider: string;
  verified_at: string;
}

const MAX_RECORDS = 20;
const MAX_TEXT = 100;

function isBoundedText(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= MAX_TEXT;
}

function isDateText(value: unknown): value is string {
  return isBoundedText(value) && !Number.isNaN(Date.parse(value));
}

function toRecord(item: unknown): OsaRecord | null {
  if (item === null || typeof item !== "object" || Array.isArray(item)) {
    return null;
  }
  const raw = item as Record<string, unknown>;
  if (!isLevelName(raw.level) || !isBoundedText(raw.method) || !isBoundedText(raw.provider) || !isDateText(raw.verified_at)) {
    return null;
  }
  return { level: raw.level, method: raw.method, provider: raw.provider, verified_at: raw.verified_at };
}

/** Bounded, four-key records; bad items dropped. null when nothing usable remains. */
export function sanitizeOsaRecords(value: unknown): OsaRecord[] | null {
  if (!Array.isArray(value)) {
    return null;
  }
  const records: OsaRecord[] = [];
  for (const item of value.slice(0, MAX_RECORDS)) {
    const record = toRecord(item);
    if (record) {
      records.push(record);
    }
  }
  return records.length > 0 ? records : null;
}

function decodePayload(idToken: string): Record<string, unknown> | null {
  const parts = idToken.split(".");
  if (parts.length !== 3) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    return parsed !== null && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/** The records in the ID token's payload (read unverified: the SDK already validated the token), or null. */
export function readOsaRecordFromIdToken(idToken: string | null): OsaRecord[] | null {
  if (!idToken) {
    return null;
  }
  const payload = decodePayload(idToken);
  return payload ? sanitizeOsaRecords(payload[OSA_RECORD_CLAIM]) : null;
}

interface SessionLike {
  user: Record<string, unknown>;
}

/**
 * beforeSessionSaved logic. The hook replaces the SDK's default ID-token
 * filtering, so the default filter is applied first (passed in, keeping this
 * module free of the SDK), then only osa/record is added: the incoming value
 * when present, else the previous one (never overwritten by undefined or empty).
 */
export function applyOsaRecord<S extends SessionLike>(
  session: S,
  idToken: string | null,
  filterDefaultClaims: (claims: Record<string, unknown>) => Record<string, unknown>,
): S {
  const previous = sanitizeOsaRecords(session.user[OSA_RECORD_CLAIM]);
  const records = readOsaRecordFromIdToken(idToken) ?? previous;
  const user = filterDefaultClaims(session.user);
  if (records) {
    user[OSA_RECORD_CLAIM] = records;
  }
  return { ...session, user };
}
