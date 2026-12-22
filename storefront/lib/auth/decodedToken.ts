/**
 * storefront/lib/auth/decodedToken.ts
 *
 * Pure (no SDK or Next.js imports) display-only decode of a cached access
 * token for the Identity Inspector's Decoded Tokens section
 * (docs/implementation/slice2a-design-note.md Decision 8). Returns the JWT payload ONLY:
 * never the header, the signature segment or the token string.
 * Every value is bounded (string length, depth, key and item counts) and a
 * claim whose NAME looks age-related is withheld (Principle 10); only the
 * names of withheld claims are reported, never their values. Decoded
 * without verifying the signature; display only, never a gate input.
 */

const MAX_STRING = 500;
const MAX_DEPTH = 6;
const MAX_KEYS = 50;
const MAX_ITEMS = 50;

const AGE_LIKE_NAME = /age|dob|birth/i;
// Claim names that merely contain "age" inside an unrelated word.
const AGE_NAME_ALLOWED = /^(.*(usage|message|image|page|stage|package|manage|storage|language|coverage).*)$/i;

export interface DecodedView {
  payload: Record<string, unknown>;
  /** Names (never values) of claims withheld for looking age-related. */
  withheld: string[];
}

function isAgeLikeName(name: string): boolean {
  if (AGE_NAME_ALLOWED.test(name) && !/dob|birth|(^|[^a-z])age([^a-z]|$)/i.test(name)) {
    return false;
  }
  return AGE_LIKE_NAME.test(name);
}

function bound(value: unknown, depth: number, withheld: string[]): unknown {
  if (typeof value === "string") {
    if (value.length > MAX_STRING) {
      return `${value.slice(0, MAX_STRING)}...`;
    }
    return value;
  }
  if (typeof value === "number" || typeof value === "boolean" || value === null) {
    return value;
  }
  if (depth >= MAX_DEPTH) {
    return "[nested value omitted]";
  }
  if (Array.isArray(value)) {
    return value.slice(0, MAX_ITEMS).map((item) => bound(item, depth + 1, withheld));
  }
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).slice(0, MAX_KEYS)) {
      if (isAgeLikeName(key)) {
        withheld.push(key);
        continue;
      }
      out[key] = bound((value as Record<string, unknown>)[key], depth + 1, withheld);
    }
    return out;
  }
  return undefined;
}

function decodeSegment(segment: string): Record<string, unknown> | null {
  try {
    const base64 = segment.replace(/-/g, "+").replace(/_/g, "/");
    const parsed = JSON.parse(Buffer.from(base64, "base64").toString("utf8"));
    if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return null;
  } catch {
    return null;
  }
}

/** Decodes the payload of a JWT, or null when it is not a decodable JWT. */
export function decodeTokenForDisplay(token: string): DecodedView | null {
  const parts = token.split(".");
  if (parts.length !== 3) {
    return null;
  }
  const payload = decodeSegment(parts[1]);
  if (payload === null) {
    return null;
  }
  const withheld: string[] = [];
  return {
    payload: bound(payload, 0, withheld) as Record<string, unknown>,
    withheld,
  };
}
