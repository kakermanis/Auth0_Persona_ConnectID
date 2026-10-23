/**
 * storefront/lib/store/catalog.ts
 *
 * Plain, framework-agnostic catalog loader/query module. Per
 * docs/slice1a-design-note.md ("Catalog data") and
 * docs/solutionArchitecture.md (Principle 1 — lib/store module boundary):
 *
 *   - No `next/server`, cookies, or any Next.js-specific import belongs in
 *     this file. It must remain importable, unchanged, by a future
 *     standalone MCP server process (Slice 3c) as well as by Next.js API
 *     routes / server components (Slice 1b onward).
 *   - Callers never pass a trusted tier/scope integer. They pass a
 *     VerificationContext built from claims they actually hold, and this
 *     module — not the caller — resolves what that context unlocks.
 */

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import type { CatalogItem, MinVerificationLabel, VerificationContext } from "./types";

const DEFAULT_CATALOG_JSON_PATH = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "data",
  "catalog.json",
);

const DEFAULT_VAULT_JSON_PATH = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "data",
  "vault",
  "catalog.json",
);

/**
 * Test-only override of the on-disk catalog path, so unit tests can point
 * this module at a fixture file (e.g. malformed JSON, a controlled set of
 * items) without touching the real catalog.json. NOT part of this
 * module's production contract — production code must never call this.
 */
let catalogPathOverride: string | null = null;

export function __setCatalogPathForTests(testPath: string): void {
  catalogPathOverride = testPath;
  cachedCatalog = null;
}

let vaultPathOverride: string | null = null;

export function __setVaultCatalogPathForTests(testPath: string): void {
  vaultPathOverride = testPath;
  cachedVault = null;
}

export function __resetCatalogPathForTests(): void {
  catalogPathOverride = null;
  vaultPathOverride = null;
  cachedCatalog = null;
  cachedVault = null;
}

function getCatalogJsonPath(): string {
  return catalogPathOverride ?? DEFAULT_CATALOG_JSON_PATH;
}

/** The literal minVerification labels recognized by the resolution model. */
const KNOWN_LABELS: readonly MinVerificationLabel[] = [
  "none",
  "16plus_estimated",
  "16plus_verified",
  "18plus_estimated",
  "18plus_verified",
];

function isKnownLabel(value: unknown): value is MinVerificationLabel {
  return typeof value === "string" && (KNOWN_LABELS as readonly string[]).includes(value);
}

/**
 * In-memory cache of the parsed catalog. Loaded lazily on first access and
 * held until reloadCatalog() is called — per the design note's "Minor
 * items" note that Next.js dev-mode HMR does not watch catalog.json as a
 * code module, so an explicit reload path is functionally required, not a
 * nice-to-have.
 */
let cachedCatalog: CatalogItem[] | null = null;
let cachedVault: CatalogItem[] | null = null;

/**
 * Reads and parses catalog.json from disk. Throws a clear, defined error
 * (rather than crashing with a raw JSON.parse/fs exception, or silently
 * returning undefined) if the file is missing or malformed — per the
 * Slice 1b test plan's "JSON loading failure path" requirement.
 */
function loadCatalogFromDisk(): CatalogItem[] {
  const catalogPath = getCatalogJsonPath();
  let raw: string;
  try {
    // The path is dynamic ONLY in tests (__setCatalogPathForTests points
    // it at a tmp fixture) — in production it's always the fixed
    // DEFAULT_CATALOG_JSON_PATH below this file. Turbopack's static
    // analysis can't see that, and without this hint it traces the whole
    // project as a build dependency (Next.js's own suggested fix is this
    // exact ignore comment) whenever a readFileSync call's path isn't
    // provably static — see the Next.js build warning this silences.
    raw = readFileSync(/* turbopackIgnore: true */ catalogPath, "utf-8");
  } catch (err) {
    throw new Error(
      `catalog.ts: failed to read catalog file at ${catalogPath}: ${(err as Error).message}`,
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    throw new Error(
      `catalog.ts: ${catalogPath} contains malformed JSON and could not be parsed: ${(err as Error).message}`,
    );
  }

  if (!Array.isArray(parsed)) {
    throw new Error(
      `catalog.ts: expected ${catalogPath} to contain a JSON array of catalog items, got ${typeof parsed}`,
    );
  }
  return parsed as CatalogItem[];
}

function getCatalog(): CatalogItem[] {
  if (cachedCatalog === null) {
    cachedCatalog = loadCatalogFromDisk();
  }
  return cachedCatalog;
}

// ---- Vault collection (docs/slice3b-design-note.md Decisions 2 and 3) ----

const VAULT_ERROR_PREFIX = "catalog.ts: vault catalog";

const ADVISORY_MODIFIERS = ["strong", "high-impact"];
const ADVISORY_QUALIFIERS = ["", "fantasy ", "fantasy war "];
const ADVISORY_NOUNS = ["violence", "horror", "imagery", "themes", "language", "horror themes", "horror imagery"];

/**
 * The closed, non-sexual vocabulary a contentAdvisory may use: semicolon-
 * separated phrases, each one of these (compared lower-case). A phrase
 * outside the list fails the load loudly.
 */
export const CONTENT_ADVISORY_PHRASES: readonly string[] = [
  "war themes",
  "crime violence",
  "dark themes",
  "mature themes",
  ...ADVISORY_MODIFIERS.flatMap((modifier) =>
    ADVISORY_QUALIFIERS.flatMap((qualifier) => ADVISORY_NOUNS.map((noun) => `${modifier} ${qualifier}${noun}`)),
  ),
];

function vaultError(detail: string): Error {
  return new Error(`${VAULT_ERROR_PREFIX}: ${detail}`);
}

function parseVaultItem(raw: unknown, index: number): CatalogItem {
  const where = `item ${index}`;
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    throw vaultError(`${where} is not an object`);
  }
  const item = raw as Record<string, unknown>;
  const text = (key: string): string => {
    const value = item[key];
    if (typeof value !== "string" || value.trim() === "") {
      throw vaultError(`${where} is missing ${key}`);
    }
    return value;
  };
  const id = text("id");
  if (!id.startsWith("vault-")) {
    throw vaultError(`${where} id must start with vault-`);
  }
  const description = text("description");
  if (!description.startsWith("Likely R18+.")) {
    throw vaultError(`${where} description must begin "Likely R18+."`);
  }
  if (item.rating !== "R18+") {
    throw vaultError(`${where} rating must be R18+`);
  }
  const contentAdvisory = text("contentAdvisory");
  for (const part of contentAdvisory.split(";")) {
    if (!CONTENT_ADVISORY_PHRASES.includes(part.trim().toLowerCase())) {
      throw vaultError(`${where} has an advisory phrase outside the closed list`);
    }
  }
  const minVerification = text("minVerification");
  if (minVerification !== "18plus_estimated" && minVerification !== "18plus_verified") {
    throw vaultError(`${where} must carry an explicit 18plus label`);
  }
  if (typeof item.price !== "number" || !Number.isFinite(item.price) || item.price <= 0) {
    throw vaultError(`${where} price must be a positive number`);
  }
  return {
    id,
    name: text("name"),
    description,
    price: item.price,
    category: text("category"),
    minVerification,
    imageUrl: text("imageUrl"),
    rating: "R18+",
    contentAdvisory,
  };
}

function loadVaultFromDisk(): CatalogItem[] {
  const vaultPath = vaultPathOverride ?? DEFAULT_VAULT_JSON_PATH;
  let raw: string;
  try {
    raw = readFileSync(/* turbopackIgnore: true */ vaultPath, "utf-8");
  } catch {
    throw vaultError("file could not be read");
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw vaultError("file is not valid JSON");
  }
  if (!Array.isArray(parsed)) {
    throw vaultError("file must contain an array");
  }
  const items = parsed.map(parseVaultItem);
  if (new Set(items.map((item) => item.id)).size !== items.length) {
    throw vaultError("ids are not unique");
  }
  return items;
}

function getVault(): CatalogItem[] {
  if (cachedVault === null) {
    cachedVault = loadVaultFromDisk();
  }
  return cachedVault;
}

/**
 * Re-reads catalog.json from disk into the in-memory cache without
 * restarting the server. Exposed via a gated API route
 * (app/api/catalog/reload/route.ts) rather than being auto-triggered on a
 * timer or file-watch, per the design note.
 *
 * If the file on disk is currently malformed/unreadable, this function
 * throws and DOES NOT touch the existing cache — the previously-good
 * in-memory catalog continues being served by listCatalogItems/
 * searchCatalog/getCatalogItem. This is the "reject the reload and keep
 * serving the last-good cache" behavior called out in the Slice 1b test
 * plan (Area 1, "reloadCatalog() malformed-file failure path").
 */
export function reloadCatalog(): void {
  const fresh = loadCatalogFromDisk(); // throws before mutating cache on failure
  cachedCatalog = fresh;
}

/**
 * Whether an item belongs to the Vault collection. Vault items come only
 * from vault/catalog.json (ids prefixed vault-, enforced on load).
 */
export function isVaultItem(item: CatalogItem): boolean {
  return item.id.startsWith("vault-");
}

/**
 * Resolves a VerificationContext to the set of minVerification labels it
 * satisfies, honoring the one-directional hierarchy from
 * docs/solutionArchitecture.md Principle 4:
 *
 *   18plus_verified  ⇒ satisfies 18plus_verified, 18plus_estimated, 16plus_verified, 16plus_estimated, none
 *   18plus_estimated ⇒ satisfies 18plus_estimated, 16plus_estimated, none (the claim closure; not 16plus_verified)
 *   16plus_verified  ⇒ satisfies 16plus_verified, 16plus_estimated, none (not 18plus_verified)
 *   16plus_estimated ⇒ satisfies 16plus_estimated, none only
 *   (no claim held)  ⇒ satisfies none only
 *
 * The implication is strictly one-directional (stronger assurance
 * satisfies weaker requirements, never the reverse) per
 * osa-compliance-specialist's condition recorded in the design note.
 */
function resolveAllowedLabels(assurance: VerificationContext): ReadonlySet<MinVerificationLabel> {
  if (assurance.tier2 === "18plus_verified") {
    return new Set<MinVerificationLabel>([
      "none",
      "16plus_estimated",
      "16plus_verified",
      "18plus_estimated",
      "18plus_verified",
    ]);
  }
  if (assurance.tier2 === "18plus_estimated") {
    return new Set<MinVerificationLabel>(["none", "16plus_estimated", "18plus_estimated"]);
  }
  if (assurance.tier1 === "16plus_verified") {
    return new Set<MinVerificationLabel>(["none", "16plus_estimated", "16plus_verified"]);
  }
  if (assurance.tier1 === "16plus_estimated") {
    return new Set<MinVerificationLabel>(["none", "16plus_estimated"]);
  }
  // No claim held at all — tier0 access is implicit/unconditional, but that
  // only ever unlocks items explicitly (or by omission, see below) labeled
  // 'none'.
  return new Set<MinVerificationLabel>(["none"]);
}

/**
 * Whether a single catalog item is visible/purchasable under the given
 * VerificationContext.
 *
 * Secure-by-default: a missing `minVerification` field, or a value that is
 * not one of the four recognized literals, is treated as the MOST
 * restrictive case (`18plus_verified`) — never as `'none'`. `'none'` is
 * itself a real, recognized literal meaning "no claim required"; it is NOT
 * the same as an omitted/unrecognized field, and must not be confused with
 * the fallback case. An authoring mistake (forgetting to set the field on
 * a new item) fails closed, not open.
 */
export function isItemAllowed(item: CatalogItem, assurance: VerificationContext): boolean {
  const allowed = resolveAllowedLabels(assurance);
  const label = item.minVerification;

  if (isKnownLabel(label)) {
    return allowed.has(label);
  }

  // Missing or unrecognized label: secure-by-default fallback requires the
  // strictest claim, regardless of what the caller holds.
  return allowed.has("18plus_verified");
}

/**
 * Returns every catalog item visible under the given VerificationContext.
 * In Slice 1b, every caller constructs `{}` (no claims held), which
 * correctly resolves to Tier 0-only (items explicitly labeled `'none'').
 */
export function listCatalogItems(assurance: VerificationContext): CatalogItem[] {
  // The STORE collection only: Vault items never appear in the main catalog
  // or in search, even for a verified 18+ caller (docs/slice3b-design-note.md).
  return getCatalog().filter((item) => isItemAllowed(item, assurance));
}

/**
 * The Vault collection under the given context: every Vault item the caller
 * may see (none unless they hold the Vault minimum). Callers must reach this
 * only after the guard says verified (components/GatedAreaPage.tsx).
 */
export function listVaultItems(assurance: VerificationContext): CatalogItem[] {
  return getVault().filter((item) => isItemAllowed(item, assurance));
}

/**
 * Case-insensitive substring search over name/description, filtered by the
 * same VerificationContext gate as listCatalogItems — search and browse
 * share one gate, per the design note ("View and purchase share one gate").
 */
export function searchCatalog(query: string, assurance: VerificationContext): CatalogItem[] {
  const needle = query.trim().toLowerCase();
  const visible = listCatalogItems(assurance);
  if (needle === "") {
    return visible;
  }
  return visible.filter(
    (item) =>
      item.name.toLowerCase().includes(needle) ||
      item.description.toLowerCase().includes(needle),
  );
}

/**
 * Returns a single catalog item by id, IF AND ONLY IF it is allowed under
 * the given VerificationContext. Returns undefined both when the id does
 * not exist and when the item exists but is gated above the caller's
 * assurance — the two cases are indistinguishable to the caller by design,
 * so that an unverified caller cannot use getCatalogItem(id) as a
 * side-channel to confirm the existence of gated content, and — more
 * importantly per the design note's "one gate" requirement — so that this
 * function can be safely reused as the single lookup a cart-add path is
 * required to go through (see carts.ts / app/api/cart/route.ts).
 */
export function getCatalogItem(
  id: string,
  assurance: VerificationContext,
): CatalogItem | undefined {
  // Finds the item in either collection (this is the lookup the cart path
  // uses) and still applies the label gate.
  return [...listCatalogItems(assurance), ...listVaultItems(assurance)].find((item) => item.id === id);
}

/**
 * The whole Vault collection, UNFILTERED, for building a context only (the
 * Vault grid needs the 18+ threshold checked). Server-side use only; it is
 * never returned to a client, and listVaultItems still gates what is served.
 */
export function vaultItemsUnfiltered(): CatalogItem[] {
  return [...getVault()];
}

/**
 * The catalog items a request needs to resolve before a context is built:
 * UNFILTERED lookup used only to learn which verification threshold to
 * consult (lib/auth/verificationContext.ts). It returns data to the server
 * caller, never to the client, and the label gate still applies to
 * everything actually served.
 */
export function findItemsForContext(ids: string[]): CatalogItem[] {
  const all = [...getCatalog(), ...getVault()];
  return all.filter((item) => ids.includes(item.id));
}
