/**
 * Tests for the Vault catalog collection and its content rule
 * (docs/slice3b-design-note.md Decisions 2 and 3, Tests 1, 2 and 6).
 */
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import path from "node:path";
import os from "node:os";
import {
  listCatalogItems,
  searchCatalog,
  getCatalogItem,
  listVaultItems,
  CONTENT_ADVISORY_PHRASES,
  __setVaultCatalogPathForTests,
  __resetCatalogPathForTests,
} from "./catalog.ts";
import { resolveGateConfig } from "../auth/verificationConfig.ts";

const root = path.resolve(import.meta.dirname, "..", "..");
const VAULT_JSON = path.join(root, "lib", "store", "data", "vault", "catalog.json");
const tmpDirs: string[] = [];

afterEach(() => {
  __resetCatalogPathForTests();
  for (const dir of tmpDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

function vaultFixture(items: unknown): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), "vault-"));
  tmpDirs.push(dir);
  const file = path.join(dir, "catalog.json");
  writeFileSync(file, JSON.stringify(items));
  return file;
}

const ALL_CLAIMS = [{}, { tier1: "16plus_estimated" as const }, { tier1: "16plus_verified" as const }, { tier2: "18plus_estimated" as const }, { tier2: "18plus_verified" as const }];
const raw = JSON.parse(readFileSync(VAULT_JSON, "utf8")) as Record<string, unknown>[];

test("the store collection never contains a vault- item, for any context, in list or search", () => {
  for (const context of ALL_CLAIMS) {
    assert.equal(listCatalogItems(context).some((i) => i.id.startsWith("vault-")), false);
    assert.equal(searchCatalog("Likely R18+", context).length, 0);
    assert.equal(searchCatalog("Gloomwood", context).some((i) => i.id.startsWith("vault-")), false);
  }
});

test("getCatalogItem resolves a Vault id only at the Vault minimum; undefined otherwise (indistinguishable from missing)", () => {
  const id = "vault-game-gloomwood-night";
  assert.equal(getCatalogItem(id, {}), undefined);
  assert.equal(getCatalogItem(id, { tier1: "16plus_verified" }), undefined);
  assert.equal(getCatalogItem(id, { tier2: "18plus_estimated" })?.id, id);
  assert.equal(getCatalogItem(id, { tier2: "18plus_verified" })?.id, id);
  assert.equal(getCatalogItem("vault-no-such-item", { tier2: "18plus_verified" }), undefined);
});

test("listVaultItems returns the 8 items only at the Vault minimum, none otherwise", () => {
  assert.equal(listVaultItems({}).length, 0);
  assert.equal(listVaultItems({ tier1: "16plus_verified" }).length, 0);
  assert.equal(listVaultItems({ tier2: "18plus_estimated" }).length, 8);
});

test("the Vault items expose rating and contentAdvisory; store items never do", () => {
  const vault = listVaultItems({ tier2: "18plus_estimated" });
  assert.ok(vault.every((i) => i.rating === "R18+" && typeof i.contentAdvisory === "string" && i.contentAdvisory.length > 0));
  assert.ok(listCatalogItems({}).every((i) => i.rating === undefined && i.contentAdvisory === undefined));
});

test("every Vault item has an explicit label equal to the label the configured VAULT_MIN_LEVEL requires", () => {
  const resolved = resolveGateConfig("18plus", { VAULT_MIN_LEVEL: "18plus_estimated" });
  assert.ok(resolved.ok);
  assert.ok(raw.every((i) => i.minVerification === resolved.config.requiredClaim));
  assert.equal(new Set(raw.map((i) => i.id)).size, raw.length);
  assert.ok(raw.every((i) => typeof i.id === "string" && (i.id as string).startsWith("vault-")));
});

test("every Vault imageUrl exists on disk under public/", () => {
  for (const item of raw) {
    assert.match(String(item.imageUrl), /^\/images\/vault\/[a-z0-9-]+\.png$/);
    assert.equal(existsSync(path.join(root, "public", String(item.imageUrl))), true, String(item.imageUrl));
  }
});

// ---- content rule ----

test("content rule: rating R18+, closed-vocabulary advisory, descriptions begin 'Likely R18+.'", () => {
  for (const item of raw) {
    assert.equal(item.rating, "R18+", String(item.id));
    assert.match(String(item.description), /^Likely R18\+\./, String(item.id));
    const parts = String(item.contentAdvisory).split(";").map((p) => p.trim());
    assert.ok(parts.length > 0);
    for (const part of parts) {
      assert.equal(CONTENT_ADVISORY_PHRASES.includes(part.toLowerCase()), true, `${item.id}: "${part}"`);
    }
  }
});

test("content rule: the loader rejects a bad rating, advisory phrase, or description (fails loudly)", () => {
  const good = raw[0];
  const bad: [string, unknown][] = [
    ["rating", { ...good, rating: "MA15+" }],
    ["advisory phrase", { ...good, contentAdvisory: "Strong horror imagery; sexual themes" }],
    ["missing advisory", { ...good, contentAdvisory: "" }],
    ["description prefix", { ...good, description: "Rated R18+. Something." }],
    ["id prefix", { ...good, id: "game-x" }],
    ["missing imageUrl", { ...good, imageUrl: undefined }],
    ["wrong label", { ...good, minVerification: "none" }],
  ];
  for (const [label, item] of bad) {
    __setVaultCatalogPathForTests(vaultFixture([item]));
    assert.throws(() => listVaultItems({ tier2: "18plus_estimated" }), /vault catalog/i, label);
  }
  __setVaultCatalogPathForTests(vaultFixture([good]));
  assert.equal(listVaultItems({ tier2: "18plus_estimated" }).length, 1);
});

test("content rule: a missing or malformed vault file fails loudly", () => {
  __setVaultCatalogPathForTests(path.join(os.tmpdir(), "no-such-vault-file.json"));
  assert.throws(() => listVaultItems({ tier2: "18plus_estimated" }), /vault catalog/i);
  const dir = mkdtempSync(path.join(os.tmpdir(), "vault-"));
  tmpDirs.push(dir);
  writeFileSync(path.join(dir, "c.json"), "{nope");
  __setVaultCatalogPathForTests(path.join(dir, "c.json"));
  assert.throws(() => listVaultItems({ tier2: "18plus_estimated" }), /vault catalog/i);
});

// Explicit-content tripwire. It must NOT flag violence, horror, mature, high-impact.
const EXPLICIT = /\b(nude|nudity|naked|nsfw|porn\w*|explicit|erotic\w*|sex|sexual\w*|sexy|fetish|lewd|hentai|ecchi|x18\+?|xxx|topless|undress\w*|strip\w*|adult (content|collectible|toy|only)s?)\b/i;

function walkFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) {
      walkFiles(full, out);
    } else {
      out.push(full);
    }
  }
  return out;
}

test("tripwire: no explicit-content term in Vault names, descriptions, advisories, categories or image filenames", () => {
  for (const item of raw) {
    const text = [item.name, item.description, item.contentAdvisory, item.category, path.basename(String(item.imageUrl))].join(" ");
    assert.doesNotMatch(text, EXPLICIT, String(item.id));
  }
  for (const file of readdirSync(path.join(root, "public", "images", "vault"))) {
    assert.doesNotMatch(file, EXPLICIT, file);
  }
});

test("tripwire sanity: it does not flag the allowed vocabulary", () => {
  for (const allowed of ["strong violence", "horror", "mature themes", "high-impact fantasy violence", "war themes", "strong language", "dark themes", "crime violence"]) {
    assert.doesNotMatch(allowed, EXPLICIT);
  }
  assert.match("sexual themes", EXPLICIT);
  assert.match("adult content", EXPLICIT);
  assert.match("X18+", EXPLICIT);
});

test("no Vault image is referenced by any Tier 0 page or the store catalog", () => {
  const store = readFileSync(path.join(root, "lib", "store", "data", "catalog.json"), "utf8");
  assert.equal(store.includes("/images/vault/"), false);
  const tier0 = [
    ...walkFiles(path.join(root, "app", "catalog")),
    ...walkFiles(path.join(root, "app", "cart")),
    path.join(root, "app", "page.tsx"),
    ...walkFiles(path.join(root, "app", "community")),
    ...walkFiles(path.join(root, "components", "community")),
    path.join(root, "lib", "community", "data", "posts.json"),
  ].filter((file) => !/\.test\./.test(file) && existsSync(file));
  for (const file of tier0) {
    assert.equal(readFileSync(file, "utf8").includes("/images/vault/"), false, path.relative(root, file));
  }
});
