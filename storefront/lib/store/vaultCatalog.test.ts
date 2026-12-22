/**
 * Tests for the Vault catalog collection: loading, separation from the store,
 * and the gate (docs/implementation/slice3b-design-note.md Decisions 2 and 3, Tests 1 and 2).
 * The loader does not validate Vault content; see the design note.
 */
import { test, afterEach, mock } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import path from "node:path";
import os from "node:os";
import {
  listCatalogItems,
  searchCatalog,
  getCatalogItem,
  listVaultItems,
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
    assert.equal(searchCatalog("Hollowbell", context).length, 0);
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

test("the Vault items are served exactly as authored in the file; store items never carry rating or contentAdvisory", () => {
  const vault = listVaultItems({ tier2: "18plus_estimated" });
  assert.equal(vault.length, raw.length);
  for (const authored of raw) {
    const served = vault.find((i) => i.id === authored.id);
    assert.ok(served, String(authored.id));
    assert.equal(served.rating, authored.rating, String(authored.id));
    assert.equal(served.contentAdvisory, authored.contentAdvisory, String(authored.id));
    assert.equal(served.description, authored.description, String(authored.id));
  }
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
    assert.match(String(item.imageUrl), /^\/images\/vault\/[A-Za-z0-9._-]+\.(png|jpg|jpeg)$/);
    assert.equal(existsSync(path.join(root, "public", String(item.imageUrl))), true, String(item.imageUrl));
  }
});

// ---- loading ----

test("the loader does not validate Vault content: any rating, description or advisory (or none) is served as authored", () => {
  const good = raw[0];
  const freeform: [string, Record<string, unknown>][] = [
    ["other rating", { ...good, rating: "MA15+" }],
    ["no rating", { ...good, rating: undefined }],
    ["description with no prefix", { ...good, description: "Rated R18+. Something." }],
    ["empty description", { ...good, description: "" }],
    ["no advisory", { ...good, contentAdvisory: undefined }],
    ["any advisory text", { ...good, contentAdvisory: "Anything at all; in any wording" }],
    ["no imageUrl", { ...good, imageUrl: undefined }],
  ];
  for (const [label, item] of freeform) {
    __setVaultCatalogPathForTests(vaultFixture([item]));
    const served = listVaultItems({ tier2: "18plus_estimated" });
    assert.equal(served.length, 1, label);
    assert.equal(served[0].id, good.id, label);
    assert.equal(served[0].rating, item.rating, label);
    assert.equal(served[0].description, item.description, label);
    assert.equal(served[0].contentAdvisory, item.contentAdvisory, label);
  }
});

test("a bad item is skipped with an error log and the remaining items still load", () => {
  const good = raw[0];
  const other = raw[1];
  const bad: [string, unknown, RegExp][] = [
    ["not an object", "SECRET-VALUE", /item 1 is not an object/],
    ["id prefix", { ...good, id: "game-x", name: "SECRET-VALUE" }, /item 1 \(game-x\) id must start with vault-/],
    ["missing id", { ...good, id: undefined, name: "SECRET-VALUE" }, /item 1 id is missing or not a string/],
    ["no label", { ...good, id: "vault-no-label", minVerification: undefined, name: "SECRET-VALUE" }, /item 1 \(vault-no-label\) minVerification must be an 18plus label/],
    ["wrong label", { ...good, id: "vault-wrong-label", minVerification: "none", name: "SECRET-VALUE" }, /item 1 \(vault-wrong-label\) minVerification must be an 18plus label/],
  ];
  for (const [label, item, expected] of bad) {
    const errorLog = mock.method(console, "error", () => {});
    __setVaultCatalogPathForTests(vaultFixture([good, item, other]));
    const served = listVaultItems({ tier2: "18plus_estimated" });
    const logged = errorLog.mock.calls.map((call) => call.arguments.join(" "));
    errorLog.mock.restore();
    assert.deepEqual(served.map((i) => i.id), [good.id, other.id], label);
    assert.equal(logged.length, 1, label);
    assert.match(logged[0], /^\[catalog\]/, label);
    assert.match(logged[0], expected, label);
    assert.doesNotMatch(logged[0], /SECRET-VALUE/, label);
  }
});

test("a skipped item never appears in the Vault or the store, by list or by id", () => {
  const good = raw[0];
  const skipped = { ...good, id: "vault-skipped", minVerification: "none" };
  const errorLog = mock.method(console, "error", () => {});
  __setVaultCatalogPathForTests(vaultFixture([good, skipped]));
  const context = { tier2: "18plus_verified" as const };
  assert.equal(getCatalogItem("vault-skipped", context), undefined);
  assert.equal(listVaultItems(context).some((i) => i.id === "vault-skipped"), false);
  assert.equal(listCatalogItems(context).some((i) => i.id === "vault-skipped"), false);
  errorLog.mock.restore();
});

test("when every item is skipped the Vault is empty, an error is logged, and nothing throws", () => {
  const errorLog = mock.method(console, "error", () => {});
  __setVaultCatalogPathForTests(vaultFixture([raw[0], "x"].map((item) => (typeof item === "string" ? item : { ...item, id: "bad" }))));
  const served = listVaultItems({ tier2: "18plus_verified" });
  const logged = errorLog.mock.calls.map((call) => call.arguments.join(" "));
  errorLog.mock.restore();
  assert.equal(served.length, 0);
  assert.equal(logged.length, 3);
  assert.match(logged[2], /every item was skipped|no valid items/i);
});

test("an empty array is a valid empty Vault without an error log", () => {
  const errorLog = mock.method(console, "error", () => {});
  __setVaultCatalogPathForTests(vaultFixture([]));
  assert.equal(listVaultItems({ tier2: "18plus_verified" }).length, 0);
  assert.equal(errorLog.mock.calls.length, 0);
  errorLog.mock.restore();
});

test("a missing, malformed or non-array vault file fails loudly", () => {
  __setVaultCatalogPathForTests(path.join(os.tmpdir(), "no-such-vault-file.json"));
  assert.throws(() => listVaultItems({ tier2: "18plus_estimated" }), /vault catalog/i);
  const dir = mkdtempSync(path.join(os.tmpdir(), "vault-"));
  tmpDirs.push(dir);
  writeFileSync(path.join(dir, "c.json"), "{nope");
  __setVaultCatalogPathForTests(path.join(dir, "c.json"));
  assert.throws(() => listVaultItems({ tier2: "18plus_estimated" }), /vault catalog/i);
  writeFileSync(path.join(dir, "obj.json"), "{}");
  __setVaultCatalogPathForTests(path.join(dir, "obj.json"));
  assert.throws(() => listVaultItems({ tier2: "18plus_estimated" }), /vault catalog/i);
});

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
