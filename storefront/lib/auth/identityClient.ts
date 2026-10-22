/**
 * storefront/lib/auth/identityClient.ts
 *
 * The single client-side boundary that fetches and parses the Identity
 * Inspector responses (GET /api/identity and GET /api/identity/tokens).
 * Pure apart from fetch and console: no SDK or Next.js imports. Every field
 * is checked and rebuilt, never cast, so a malformed or older-shaped
 * response can never put a half-built state in front of the renderer: an
 * unusable body becomes { kind: "error" }. Display only, never a gate.
 *
 * The debug line logs key names and array-ness only, never values.
 */
import type { AudienceView, MergedIdentity, VerificationRecord } from "@/lib/auth/identityProjection";
import { sanitizeOsaRecords } from "@/lib/auth/osaRecord";
import { LEVEL_NAMES } from "@/lib/auth/verificationConfig";
import type { InspectorState } from "@/components/IdentityPanelContent";
import type { DecodedTokenEntry } from "@/components/DecodedTokensSection";

type Plain = Record<string, unknown>;

function asPlain(value: unknown): Plain | null {
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    return value as Plain;
  }
  return null;
}

function finite(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  return null;
}

function parseLastAttempt(value: unknown): MergedIdentity["osa"]["last_attempt"] {
  const source = asPlain(value);
  if (source === null) {
    return null;
  }
  const { threshold, outcome } = source;
  if ((threshold === "16plus" || threshold === "18plus") && (outcome === "not_of_age" || outcome === "inconclusive")) {
    return { threshold, outcome };
  }
  return null;
}

function parseOsa(value: unknown): MergedIdentity["osa"] | null {
  const source = asPlain(value);
  const claimsSource = source === null ? null : asPlain(source.claims);
  if (source === null || claimsSource === null) {
    return null;
  }
  const claims = {} as MergedIdentity["osa"]["claims"];
  for (const level of LEVEL_NAMES) {
    claims[level] = claimsSource[level] === true;
  }
  return { claims, last_attempt: parseLastAttempt(source.last_attempt) };
}

function parseIdentity(value: unknown): MergedIdentity | null {
  const source = asPlain(value);
  if (source === null) {
    return null;
  }
  const osa = parseOsa(source.osa);
  const iat = finite(source.iat);
  const exp = finite(source.exp);
  const expiresIn = finite(source.expires_in_s);
  if (osa === null || iat === null || exp === null || expiresIn === null) {
    return null;
  }
  if (source.source !== "community" && source.source !== "vault") {
    return null;
  }
  return { source: source.source, expired: source.expired === true, iat, exp, expires_in_s: expiresIn, osa };
}

function parseTokenView(value: unknown): AudienceView | null {
  const source = asPlain(value);
  if (source === null || typeof source.audience !== "string") {
    return null;
  }
  const { name, status } = source;
  if (name !== "community" && name !== "vault") {
    return null;
  }
  if (status !== "present" && status !== "expired" && status !== "not_loaded") {
    return null;
  }
  const view: AudienceView = { name, audience: source.audience, status };
  if (status !== "not_loaded") {
    view.scope = Array.isArray(source.scope) ? source.scope.filter((item): item is string => typeof item === "string") : [];
    view.expires_in_s = finite(source.expires_in_s) ?? 0;
  }
  return view;
}

function parseList<T>(value: unknown, parseItem: (item: unknown) => T | null): T[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const out: T[] = [];
  for (const item of value) {
    const parsed = parseItem(item);
    if (parsed !== null) {
      out.push(parsed);
    }
  }
  return out;
}

function parseVerifications(value: unknown): VerificationRecord[] {
  return sanitizeOsaRecords(value) ?? [];
}

/** Fetches GET /api/identity and returns a state the renderer can always safely draw. */
export async function loadIdentity(): Promise<InspectorState> {
  try {
    const response = await fetch("/api/identity", { cache: "no-store" });
    if (response.status === 401) {
      return { kind: "signed_out" };
    }
    if (!response.ok) {
      return { kind: "error" };
    }
    const body = asPlain(await response.json());
    if (body === null) {
      console.log("[debug] inspector: response is not an object");
      return { kind: "error" };
    }
    console.log(
      `[debug] inspector: response keys=${Object.keys(body).join(",")} verificationsIsArray=${Array.isArray(body.verifications)} tokensIsArray=${Array.isArray(body.tokens)}`,
    );
    if (!("identity" in body) && !("tokens" in body) && !("verifications" in body)) {
      return { kind: "error" };
    }
    return {
      kind: "loaded",
      identity: parseIdentity(body.identity),
      verifications: parseVerifications(body.verifications),
      tokens: parseList(body.tokens, parseTokenView),
    };
  } catch {
    return { kind: "error" };
  }
}

function parseDecodedEntry(value: unknown): DecodedTokenEntry | null {
  const source = asPlain(value);
  if (source === null || typeof source.audience !== "string") {
    return null;
  }
  const payload = asPlain(source.payload);
  const { name, status } = source;
  if (payload === null || (name !== "community" && name !== "vault") || (status !== "present" && status !== "expired")) {
    return null;
  }
  return { name, audience: source.audience, status, payload };
}

/** Fetches GET /api/identity/tokens; null when the response is unusable. */
export async function loadDecodedTokens(): Promise<DecodedTokenEntry[] | null> {
  try {
    const response = await fetch("/api/identity/tokens", { cache: "no-store" });
    if (!response.ok) {
      return null;
    }
    const body = asPlain(await response.json());
    if (body === null || !Array.isArray(body.tokens)) {
      return null;
    }
    return parseList(body.tokens, parseDecodedEntry);
  } catch {
    return null;
  }
}
