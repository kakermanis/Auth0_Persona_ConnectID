/**
 * Unit tests for catalog.ts, against the Slice 1b test plan
 * (docs/implementation/slice1b-test-plan.md, Area 1).
 *
 * Run with: node --test lib/store/catalog.test.ts
 * (or node --test lib/store/*.test.ts to run all lib/store unit tests)
 */
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync, mkdtempSync, rmSync } from "node:fs";
import path from "node:path";
import os from "node:os";
import {
  listCatalogItems,
  searchCatalog,
  getCatalogItem,
  isItemAllowed,
  reloadCatalog,
  __setCatalogPathForTests,
  __resetCatalogPathForTests,
} from "./catalog.ts";

let fixtureDir: string;
let fixturePath: string;

function writeFixture(items: unknown) {
  writeFileSync(fixturePath, JSON.stringify(items), "utf-8");
}

before(() => {
  fixtureDir = mkdtempSync(path.join(os.tmpdir(), "catalog-test-"));
  fixturePath = path.join(fixtureDir, "catalog.json");
});

after(() => {
  __resetCatalogPathForTests();
  rmSync(fixtureDir, { recursive: true, force: true });
});

beforeEach(() => {
  __setCatalogPathForTests(fixturePath);
});

const FIXTURE_ITEMS = [
  { id: "t0-explicit", name: "Tier0 explicit", description: "d", price: 1, category: "c", minVerification: "none" },
  { id: "t0-missing", name: "Tier0 by omission?", description: "d", price: 1, category: "c" },
  { id: "t0-typo", name: "Tier0 typo label", description: "d", price: 1, category: "c", minVerification: "18plus_verifed" },
  { id: "t1-est", name: "Tier1 estimated", description: "d", price: 1, category: "c", minVerification: "16plus_estimated" },
  { id: "t1-ver", name: "Tier1 verified", description: "d", price: 1, category: "c", minVerification: "16plus_verified" },
  { id: "t2", name: "Tier2", description: "search-keyword-xyz", price: 1, category: "c", minVerification: "18plus_verified" },
];

test("listCatalogItems({}) returns only items explicitly labeled 'none' — never 16plus_* or 18plus_verified, and never a missing/malformed-label item (secure-by-default)", () => {
  writeFixture(FIXTURE_ITEMS);
  const items = listCatalogItems({});
  const ids = items.map((i) => i.id).sort();
  assert.deepEqual(ids, ["t0-explicit"]);
});

test("missing minVerification field is excluded from an empty-context query (secure-by-default: omission requires 18plus_verified)", () => {
  writeFixture(FIXTURE_ITEMS);
  const items = listCatalogItems({});
  assert.ok(!items.some((i) => i.id === "t0-missing"));
  // but it IS visible to a full 18plus_verified context
  const withTier2 = listCatalogItems({ tier2: "18plus_verified" });
  assert.ok(withTier2.some((i) => i.id === "t0-missing"));
});

test("unrecognized/malformed minVerification string (typo) is treated as requiring 18plus_verified", () => {
  writeFixture(FIXTURE_ITEMS);
  assert.equal(
    isItemAllowed(FIXTURE_ITEMS.find((i) => i.id === "t0-typo") as never, {}),
    false,
  );
  assert.equal(
    isItemAllowed(FIXTURE_ITEMS.find((i) => i.id === "t0-typo") as never, {
      tier2: "18plus_verified",
    }),
    true,
  );
});

test("searchCatalog applies the same Tier-0-only filter as listCatalogItems — search is not a bypass", () => {
  writeFixture(FIXTURE_ITEMS);
  // "search-keyword-xyz" only appears in the Tier2 item's description.
  const results = searchCatalog("search-keyword-xyz", {});
  assert.deepEqual(results, []);
  const resultsWithClaim = searchCatalog("search-keyword-xyz", { tier2: "18plus_verified" });
  assert.equal(resultsWithClaim.length, 1);
});

test("getCatalogItem for a nonexistent id returns undefined, not a thrown error", () => {
  writeFixture(FIXTURE_ITEMS);
  assert.equal(getCatalogItem("does-not-exist", {}), undefined);
});

test("getCatalogItem for an id that exists but is above the caller's assurance also returns undefined (indistinguishable from nonexistent)", () => {
  writeFixture(FIXTURE_ITEMS);
  assert.equal(getCatalogItem("t2", {}), undefined);
  assert.ok(getCatalogItem("t2", { tier2: "18plus_verified" }));
});

test("catalog.json is read once and cached — a second query does not re-read the file", () => {
  writeFixture(FIXTURE_ITEMS);
  listCatalogItems({}); // triggers first read
  // Mutate the file on disk without calling reloadCatalog().
  writeFixture([]);
  const stillCached = listCatalogItems({});
  assert.equal(stillCached.length, 1, "expected stale cached data, not the just-written empty array");
});

test("reloadCatalog() re-reads the file and replaces the cached data", () => {
  writeFixture(FIXTURE_ITEMS);
  listCatalogItems({}); // populate cache
  writeFixture([
    { id: "new-item", name: "New", description: "d", price: 1, category: "c", minVerification: "none" },
  ]);
  reloadCatalog();
  const afterReload = listCatalogItems({});
  assert.deepEqual(afterReload.map((i) => i.id), ["new-item"]);
});

test("JSON loading failure path: malformed catalog.json throws a clear, defined error rather than an unhandled parse exception", () => {
  writeFileSync(fixturePath, "{ this is not valid JSON", "utf-8");
  assert.throws(() => listCatalogItems({}), /malformed JSON/);
});

test("reloadCatalog() malformed-file failure path: does not discard the previously-good cache on failure", () => {
  writeFixture(FIXTURE_ITEMS);
  listCatalogItems({}); // populate good cache
  writeFileSync(fixturePath, "{ broken", "utf-8");
  assert.throws(() => reloadCatalog(), /malformed JSON/);
  // Cache must still serve the last-known-good data.
  const stillGood = listCatalogItems({});
  assert.equal(stillGood.length, 1);
  assert.equal(stillGood[0].id, "t0-explicit");
});

test("hierarchy is one-directional: 18plus_verified satisfies everything, 16plus_verified does not satisfy 18plus_verified-labeled items, 16plus_estimated only satisfies itself/none", () => {
  writeFixture(FIXTURE_ITEMS);
  assert.equal(isItemAllowed(FIXTURE_ITEMS[4] as never, { tier1: "16plus_estimated" }), false); // t1-ver needs 16plus_verified+
  assert.equal(isItemAllowed(FIXTURE_ITEMS[4] as never, { tier1: "16plus_verified" }), true);
  assert.equal(isItemAllowed(FIXTURE_ITEMS[5] as never, { tier1: "16plus_verified" }), false); // t2 needs 18plus_verified
  assert.equal(isItemAllowed(FIXTURE_ITEMS[5] as never, { tier2: "18plus_verified" }), true);
});

test("every item in the real catalog.json has a non-empty imageUrl (Slice 1.5, docs/implementation/slice1_5-notes.md Decision 1 — required, not optional)", async () => {
  __resetCatalogPathForTests(); // point back at the real on-disk catalog.json for this one test
  const items = listCatalogItems({});
  assert.ok(items.length > 0, "expected the real catalog to contain items");
  for (const item of items) {
    assert.equal(
      typeof item.imageUrl,
      "string",
      `catalog item ${item.id} is missing imageUrl`,
    );
    assert.ok(
      item.imageUrl.trim().length > 0,
      `catalog item ${item.id} has an empty imageUrl`,
    );
    assert.ok(
      item.imageUrl.startsWith("/"),
      `catalog item ${item.id}'s imageUrl ("${item.imageUrl}") must be root-relative`,
    );
  }
  __setCatalogPathForTests(fixturePath); // restore the fixture override for subsequent tests
});

// ---- Slice 3b: 18plus_estimated label and hierarchy (docs/implementation/slice3b-design-note.md Decision 3, Test 7) ----

import type { CatalogItem, MinVerificationLabel, VerificationContext } from "./types";

const LABELS: MinVerificationLabel[] = ["none", "16plus_estimated", "16plus_verified", "18plus_estimated", "18plus_verified"];

function labelled(label: string): CatalogItem {
  return { id: `l-${label}`, name: "n", description: "d", price: 1, category: "c", imageUrl: "/i.png", minVerification: label };
}

// Claim closure: E16 -> E16; V16 -> V16,E16; E18 -> E18,E16; V18 -> V18,E18,V16,E16 (all plus "none").
const EXPECTED: [string, VerificationContext, MinVerificationLabel[]][] = [
  ["no claim", {}, ["none"]],
  ["16plus_estimated", { tier1: "16plus_estimated" }, ["none", "16plus_estimated"]],
  ["16plus_verified", { tier1: "16plus_verified" }, ["none", "16plus_estimated", "16plus_verified"]],
  ["18plus_estimated", { tier2: "18plus_estimated" }, ["none", "16plus_estimated", "18plus_estimated"]],
  ["18plus_verified", { tier2: "18plus_verified" }, ["none", "16plus_estimated", "16plus_verified", "18plus_estimated", "18plus_verified"]],
];

for (const [name, context, allowed] of EXPECTED) {
  test(`label hierarchy: holder of ${name} satisfies exactly ${allowed.join(", ")}`, () => {
    const satisfied = LABELS.filter((label) => isItemAllowed(labelled(label), context));
    assert.deepEqual(satisfied, LABELS.filter((label) => allowed.includes(label)));
  });
}

test("18plus_estimated does not satisfy 16plus_verified or 18plus_verified; 16plus claims never satisfy 18plus labels", () => {
  assert.equal(isItemAllowed(labelled("16plus_verified"), { tier2: "18plus_estimated" }), false);
  assert.equal(isItemAllowed(labelled("18plus_verified"), { tier2: "18plus_estimated" }), false);
  assert.equal(isItemAllowed(labelled("18plus_estimated"), { tier1: "16plus_verified" }), false);
});

test("an unrecognised label still needs the strictest claim (fail closed), including for an 18plus_estimated holder", () => {
  assert.equal(isItemAllowed(labelled("18plus_estimted"), { tier2: "18plus_estimated" }), false);
  assert.equal(isItemAllowed(labelled("18plus_estimted"), { tier2: "18plus_verified" }), true);
});
