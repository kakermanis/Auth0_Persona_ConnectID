/**
 * storefront/lib/auth/osaRecord.ts
 *
 * Pure (no SDK or Next.js imports) logic for the `osa/record` ID-token claim
 * (docs/implementation/slice2a-design-note.md Decisions 1 and 8). The Post-Login Action sets
 * the claim on the ID token; the beforeSessionSaved hook in lib/auth0.ts
 * copies ONLY this claim into session.user, bounded (8 items, six guarded keys), and keeps the previous
 * value when the incoming ID token is null or lacks it.
 *
 * Display data only: no gate, guard or resource reads it (Principle 9). It
 * carries no template id, attempt, outcome or age. The inquiry id is an opaque reference, guarded to inq_<alphanumerics>.
 */

import { isLevelName } from "@/lib/auth/verificationConfig";

export const OSA_RECORD_CLAIM = "https://claims.kitsunekollective.demo/osa/record";

export interface OsaRecord {
  level: string;
  method: string;
  provider: string;
  verification_types: string[];
  verified_at: string;
  inquiry_id?: string;
}

const MAX_RECORDS = 8;
const MAX_TYPES = 5;
const METHODS = ["selfie", "connectid", "government_id"];
const PROVIDERS = ["persona"];
const TYPE_RE = /^verification\/[a-z0-9-]+$/;
const INQUIRY_RE = /^inq_[A-Za-z0-9]+$/;
const ISO_DATE_TIME_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;

function isShortString(value: unknown, max: number): value is string {
  return typeof value === "string" && value.length <= max;
}

function isClosedValue(value: unknown, allowed: string[]): value is string {
  return isShortString(value, 32) && allowed.includes(value);
}

function isDisplayDate(value: unknown): value is string {
  return isShortString(value, 40) && ISO_DATE_TIME_RE.test(value) && !Number.isNaN(Date.parse(value));
}

function isDisplayType(value: unknown): value is string {
  return isShortString(value, 64) && TYPE_RE.test(value);
}

function toRecord(item: unknown): OsaRecord | null {
  if (item === null || typeof item !== "object" || Array.isArray(item)) {
    return null;
  }
  const raw = item as Record<string, unknown>;
  if (!isLevelName(raw.level) || !isClosedValue(raw.method, METHODS) || !isClosedValue(raw.provider, PROVIDERS) || !isDisplayDate(raw.verified_at)) {
    return null;
  }
  const types = Array.isArray(raw.verification_types) ? raw.verification_types : [];
  const record: OsaRecord = {
    level: raw.level,
    method: raw.method,
    provider: raw.provider,
    verification_types: types.filter(isDisplayType).slice(0, MAX_TYPES),
    verified_at: raw.verified_at,
  };
  if (isShortString(raw.inquiry_id, 64) && INQUIRY_RE.test(raw.inquiry_id)) {
    record.inquiry_id = raw.inquiry_id;
  }
  return record;
}

/** Bounded, six-key records; items failing a guard dropped. null when nothing usable remains. */
export function sanitizeOsaRecords(value: unknown): OsaRecord[] | null {
  if (!Array.isArray(value)) {
    return null;
  }
  const records: OsaRecord[] = [];
  for (const item of value) {
    const record = toRecord(item);
    if (record) {
      records.push(record);
    }
  }
  return records.length > 0 ? records.slice(0, MAX_RECORDS) : null;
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
