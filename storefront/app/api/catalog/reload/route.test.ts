/**
 * Integration tests for POST /api/catalog/reload, against
 * docs/implementation/slice1b-test-plan.md Area 5 ("Reload endpoint" scenarios).
 */
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync, mkdtempSync, rmSync } from "node:fs";
import path from "node:path";
import os from "node:os";

let fixtureDir: string;
let fixturePath: string;
const ORIGINAL_NODE_ENV = process.env.NODE_ENV;
const ORIGINAL_SECRET = process.env.CATALOG_RELOAD_SECRET;

function writeFixture(items: unknown) {
  writeFileSync(fixturePath, JSON.stringify(items), "utf-8");
}

// @types/node types NODE_ENV as a readonly literal; the route under test
// reads it via process.env.NODE_ENV at runtime like any other env var, so
// a cast through a plain string-indexed object is the correct way to
// mutate it for this test, not a bug to work around differently.
function setNodeEnv(value: string | undefined) {
  (process.env as Record<string, string | undefined>).NODE_ENV = value;
}

beforeEach(() => {
  fixtureDir = mkdtempSync(path.join(os.tmpdir(), "reload-route-test-"));
  fixturePath = path.join(fixtureDir, "catalog.json");
  writeFixture([
    { id: "seed-1", name: "Seed", description: "d", price: 1, category: "c", minVerification: "none" },
  ]);
  setNodeEnv("development");
  delete process.env.CATALOG_RELOAD_SECRET;
});

afterEach(async () => {
  setNodeEnv(ORIGINAL_NODE_ENV);
  if (ORIGINAL_SECRET === undefined) {
    delete process.env.CATALOG_RELOAD_SECRET;
  } else {
    process.env.CATALOG_RELOAD_SECRET = ORIGINAL_SECRET;
  }
  const { __resetCatalogPathForTests } = await import("@/lib/store/catalog");
  __resetCatalogPathForTests();
  rmSync(fixtureDir, { recursive: true, force: true });
});

test("reload endpoint happy path: after catalog.json changes on disk, a subsequent catalog query reflects the change without a restart", async () => {
  const catalog = await import("@/lib/store/catalog");
  catalog.__setCatalogPathForTests(fixturePath);
  catalog.listCatalogItems({}); // populate initial cache

  writeFixture([
    { id: "seed-2", name: "New Seed", description: "d", price: 1, category: "c", minVerification: "none" },
  ]);

  const { POST } = await import("@/app/api/catalog/reload/route");
  const { NextRequest } = await import("next/server");
  const req = new NextRequest("http://localhost/api/catalog/reload", { method: "POST" });
  const res = await POST(req);
  assert.equal(res.status, 200);

  const items = catalog.listCatalogItems({});
  assert.deepEqual(items.map((i) => i.id), ["seed-2"]);
});

test("reload endpoint production gate: NODE_ENV === 'production' returns 404 and does not reload", async () => {
  const catalog = await import("@/lib/store/catalog");
  catalog.__setCatalogPathForTests(fixturePath);
  catalog.listCatalogItems({}); // populate cache with seed-1

  setNodeEnv("production");
  writeFixture([
    { id: "seed-2", name: "New Seed", description: "d", price: 1, category: "c", minVerification: "none" },
  ]);

  const { POST } = await import("@/app/api/catalog/reload/route");
  const { NextRequest } = await import("next/server");
  const req = new NextRequest("http://localhost/api/catalog/reload", { method: "POST" });
  const res = await POST(req);
  assert.equal(res.status, 404);

  // Cache must still reflect the pre-reload (seed-1) data.
  const items = catalog.listCatalogItems({});
  assert.deepEqual(items.map((i) => i.id), ["seed-1"]);
});

test("reload endpoint shared-secret failure path: missing/wrong secret is rejected and does not reload", async () => {
  process.env.CATALOG_RELOAD_SECRET = "correct-secret";
  const catalog = await import("@/lib/store/catalog");
  catalog.__setCatalogPathForTests(fixturePath);
  catalog.listCatalogItems({}); // populate cache with seed-1

  writeFixture([
    { id: "seed-2", name: "New Seed", description: "d", price: 1, category: "c", minVerification: "none" },
  ]);

  const { POST } = await import("@/app/api/catalog/reload/route");
  const { NextRequest } = await import("next/server");

  // Missing header
  const reqMissing = new NextRequest("http://localhost/api/catalog/reload", { method: "POST" });
  const resMissing = await POST(reqMissing);
  assert.equal(resMissing.status, 401);

  // Wrong header
  const reqWrong = new NextRequest("http://localhost/api/catalog/reload", {
    method: "POST",
    headers: { "x-catalog-reload-secret": "wrong" },
  });
  const resWrong = await POST(reqWrong);
  assert.equal(resWrong.status, 401);

  // Cache must still reflect the pre-reload (seed-1) data — neither attempt reloaded.
  const items = catalog.listCatalogItems({});
  assert.deepEqual(items.map((i) => i.id), ["seed-1"]);
});

test("reload endpoint malformed-JSON failure path: reload fails with a defined error response, and normal catalog queries keep serving last-good data", async () => {
  const catalog = await import("@/lib/store/catalog");
  catalog.__setCatalogPathForTests(fixturePath);
  catalog.listCatalogItems({}); // populate good cache with seed-1

  writeFileSync(fixturePath, "{ not valid json", "utf-8");

  const { POST } = await import("@/app/api/catalog/reload/route");
  const { NextRequest } = await import("next/server");
  const req = new NextRequest("http://localhost/api/catalog/reload", { method: "POST" });
  const res = await POST(req);
  assert.equal(res.status, 500);

  const items = catalog.listCatalogItems({});
  assert.deepEqual(items.map((i) => i.id), ["seed-1"]);
});
