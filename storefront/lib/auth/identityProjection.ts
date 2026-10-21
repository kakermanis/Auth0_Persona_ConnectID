/**
 * storefront/lib/auth/identityProjection.ts
 *
 * Pure allowlist projection for the Identity Inspector (no SDK or Next.js
 * imports), per docs/slice2a-design-note.md Decision 8 and
 * docs/solutionArchitecture.md Principle 11. Turns the cached audience
 * tokens into the display-only body of GET /api/identity.
 *
 * The output is built field by field from validated values; nothing is
 * spread or copied from the token. Never exposed: any token string,
 * header, signature, sub, email, name, inquiry_id, template_id,
 * verification_types, or anything age-related. Decoding is unverified
 * because the result is display only and never a gate input.
 */
import {
  OSA_ACR_CLAIM,
  OSA_AMR_CLAIM,
  OSA_CLAIMS_CLAIM,
  OSA_IVM_CLAIM,
  OSA_LAST_ATTEMPT_CLAIM,
  OSA_VERIFICATION_CLAIM,
  type DecodedAccessTokenClaims,
} from "@/lib/auth/osaClaims";
import { LEVEL_NAMES, isLevelName, type LevelName } from "@/lib/auth/verificationConfig";

export type AudienceName = "community" | "vault";
export type AudienceStatus = "present" | "expired" | "not_loaded";

export interface VerificationRecord {
  level: LevelName;
  method: string;
  provider: string;
  verified_at: string;
}

export interface LastAttempt {
  threshold: "16plus" | "18plus";
  outcome: "not_of_age" | "inconclusive";
}

export interface OsaProjection {
  claims: Record<LevelName, boolean>;
  acr: string | null;
  amr: string[];
  ivm: string[];
  verification: VerificationRecord[];
  last_attempt: LastAttempt | null;
}

export interface AudienceView {
  name: AudienceName;
  audience: string;
  status: AudienceStatus;
  scope?: string[];
  iat?: number;
  exp?: number;
  expires_in_s?: number;
  osa?: OsaProjection;
}

/** One cached token for an audience (session.accessTokens[] or tokenSet). */
export interface CachedToken {
  token: string;
  expiresAt: number;
}

/**
 * One audience's input: its fixed identity plus EVERY cached candidate for
 * it. The SDK can hold several entries per audience, so the projection
 * picks one deterministically (never first-match).
 */
export interface AudienceInput {
  name: AudienceName;
  audience: string;
  candidates: CachedToken[];
}

const MAX_STRING = 200;
const MAX_LIST = 10;
const MAX_RECORDS = 10;

function decodePayload(token: string): DecodedAccessTokenClaims | null {
  const parts = token.split(".");
  if (parts.length !== 3) {
    return null;
  }
  try {
    const base64url = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const json = Buffer.from(base64url, "base64").toString("utf8");
    const parsed = JSON.parse(json);
    if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

function asObject(value: unknown): Record<string, unknown> | null {
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

function boundedString(value: unknown): string | null {
  if (typeof value === "string" && value.length > 0 && value.length <= MAX_STRING) {
    return value;
  }
  return null;
}

function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const out: string[] = [];
  for (const item of value.slice(0, MAX_LIST)) {
    const text = boundedString(item);
    if (text !== null) {
      out.push(text);
    }
  }
  return out;
}

function validDateString(value: unknown): string | null {
  const text = boundedString(value);
  if (text === null || Number.isNaN(Date.parse(text))) {
    return null;
  }
  return text;
}

function projectClaims(value: unknown): Record<LevelName, boolean> {
  const source = asObject(value);
  const claims = {} as Record<LevelName, boolean>;
  for (const level of LEVEL_NAMES) {
    claims[level] = source !== null && source[level] === true;
  }
  return claims;
}

function projectVerification(value: unknown): VerificationRecord[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const records: VerificationRecord[] = [];
  for (const item of value.slice(0, MAX_RECORDS)) {
    const record = asObject(item);
    if (record === null) {
      continue;
    }
    const { level } = record;
    const method = boundedString(record.method);
    const provider = boundedString(record.provider);
    const verifiedAt = validDateString(record.verified_at);
    if (isLevelName(level) && method !== null && provider !== null && verifiedAt !== null) {
      records.push({ level, method, provider, verified_at: verifiedAt });
    }
  }
  return records;
}

function projectLastAttempt(value: unknown): LastAttempt | null {
  const source = asObject(value);
  if (source === null) {
    return null;
  }
  const { threshold, outcome } = source;
  if (threshold !== "16plus" && threshold !== "18plus") {
    return null;
  }
  if (outcome !== "not_of_age" && outcome !== "inconclusive") {
    return null;
  }
  return { threshold, outcome };
}

function projectOsa(payload: DecodedAccessTokenClaims): OsaProjection {
  return {
    claims: projectClaims(payload[OSA_CLAIMS_CLAIM]),
    acr: boundedString(payload[OSA_ACR_CLAIM]),
    amr: stringList(payload[OSA_AMR_CLAIM]),
    ivm: stringList(payload[OSA_IVM_CLAIM]),
    verification: projectVerification(payload[OSA_VERIFICATION_CLAIM]),
    last_attempt: projectLastAttempt(payload[OSA_LAST_ATTEMPT_CLAIM]),
  };
}

function finiteNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  return null;
}

interface DecodedCandidate {
  payload: DecodedAccessTokenClaims;
  /** null when the token's iat is missing or not a finite number. */
  iat: number | null;
  exp: number;
  expiresAt: number;
}

function decodeCandidate(candidate: CachedToken): DecodedCandidate | null {
  const payload = decodePayload(candidate.token);
  if (payload === null) {
    return null;
  }
  const iat = finiteNumber(payload.iat);
  const exp = finiteNumber(payload.exp);
  if (exp === null) {
    return null;
  }
  return { payload, iat, exp, expiresAt: candidate.expiresAt };
}

/** Greatest expiresAt wins; ties break on the greater decoded iat. */
function isBetter(candidate: DecodedCandidate, best: DecodedCandidate): boolean {
  if (candidate.expiresAt !== best.expiresAt) {
    return candidate.expiresAt > best.expiresAt;
  }
  return (candidate.iat ?? 0) > (best.iat ?? 0);
}

export function projectAudience(input: AudienceInput, nowSeconds: number): AudienceView {
  const notLoaded: AudienceView = {
    name: input.name,
    audience: input.audience,
    status: "not_loaded",
  };
  let best: DecodedCandidate | null = null;
  for (const candidate of input.candidates) {
    const decoded = decodeCandidate(candidate);
    if (decoded !== null && (best === null || isBetter(decoded, best))) {
      best = decoded;
    }
  }
  if (best === null) {
    // No candidates, or only malformed/opaque ones: nothing displayable.
    return notLoaded;
  }
  // scope comes from the JWT claim, not the SDK's AccessTokenSet.scope.
  const rawScope = best.payload.scope;
  const scope = typeof rawScope === "string" ? stringList(rawScope.split(" ")) : [];
  const remaining = best.exp - nowSeconds;
  const status: AudienceStatus = remaining > 0 ? "present" : "expired";
  const view: AudienceView = {
    name: input.name,
    audience: input.audience,
    status,
    scope,
    exp: best.exp,
    expires_in_s: Math.max(remaining, 0),
    osa: projectOsa(best.payload),
  };
  if (best.iat !== null) {
    view.iat = best.iat;
  }
  return view;
}

export interface MergedIdentity {
  source: AudienceName;
  expired: boolean;
  iat: number;
  exp: number;
  expires_in_s: number;
  osa: OsaProjection;
}

/** A token's iat may run slightly ahead of the server clock; further is treated as malformed. */
const MAX_IAT_SKEW_S = 300;

function validIatForMerge(view: AudienceView, nowSeconds: number): boolean {
  const iat = view.iat;
  if (iat === undefined || typeof iat !== "number" || !Number.isFinite(iat) || iat < 0) {
    return false;
  }
  return iat <= nowSeconds + MAX_IAT_SKEW_S;
}

/**
 * Winner order, comparing iat values to each other only (never to the
 * server clock): greatest iat, then present over expired, then configured
 * order (community before vault; the earlier list entry wins).
 */
function beatsForMerge(candidate: AudienceView, best: AudienceView): boolean {
  const candidateIat = candidate.iat ?? 0;
  const bestIat = best.iat ?? 0;
  if (candidateIat !== bestIat) {
    return candidateIat > bestIat;
  }
  if (candidate.status !== best.status) {
    return candidate.status === "present";
  }
  return false;
}

function mergeIdentity(tokens: AudienceView[], nowSeconds: number): MergedIdentity | null {
  let best: AudienceView | null = null;
  for (const view of tokens) {
    const usable = view.status !== "not_loaded" && view.osa !== undefined && validIatForMerge(view, nowSeconds);
    if (usable && (best === null || beatsForMerge(view, best))) {
      best = view;
    }
  }
  if (best === null || best.osa === undefined) {
    return null;
  }
  // The WHOLE osa block of the single winning token; never a union.
  return {
    source: best.name,
    expired: best.status === "expired",
    iat: best.iat ?? 0,
    exp: best.exp ?? 0,
    expires_in_s: best.expires_in_s ?? 0,
    osa: best.osa,
  };
}

export function projectIdentity(
  inputs: AudienceInput[],
  nowSeconds: number,
): { identity: MergedIdentity | null; tokens: AudienceView[] } {
  const tokens = inputs.map((input) => projectAudience(input, nowSeconds));
  return { identity: mergeIdentity(tokens, nowSeconds), tokens };
}
