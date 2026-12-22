/**
 * Tests for the async buildVerificationContext (docs/implementation/slice3b-design-note.md
 * Decision 3): the context is built from the guard, consulting a threshold
 * only when the requested item needs it, never from client input.
 */
import { test, mock, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import type { CatalogItem } from "@/lib/store/types";

const guardCalls: string[] = [];
let results: Record<string, unknown> = {};

before(() => {
  mock.module("@/lib/auth/session", {
    namedExports: {
      resolveVerification: async (threshold: string) => {
        guardCalls.push(threshold);
        return results[threshold] ?? { status: "unauthenticated" };
      },
    },
  });
});

beforeEach(() => {
  guardCalls.length = 0;
  results = {};
});

function item(minVerification?: string): CatalogItem {
  return { id: "x", name: "n", description: "d", price: 1, category: "c", imageUrl: "/i.png", minVerification };
}

async function build(requested?: CatalogItem[]) {
  const { buildVerificationContext } = await import("./verificationContext.ts");
  return buildVerificationContext(requested);
}

test("it is async and returns a promise", async () => {
  const { buildVerificationContext } = await import("./verificationContext.ts");
  assert.ok(buildVerificationContext() instanceof Promise);
});

test("no items, or only Tier 0 items: {} and no guard (token) calls", async () => {
  assert.deepEqual(await build(), {});
  assert.deepEqual(await build([item("none"), item("none")]), {});
  assert.deepEqual(guardCalls, []);
});

test("a 16+ item consults only the 16plus threshold; verified claim gives tier1", async () => {
  results["16plus"] = { status: "verified" };
  assert.deepEqual(await build([item("16plus_estimated")]), { tier1: "16plus_estimated" });
  assert.deepEqual(guardCalls, ["16plus"]);
});

test("an unverified guard result gives no tier", async () => {
  results["16plus"] = { status: "unverified", lastAttempt: "not_of_age" };
  assert.deepEqual(await build([item("16plus_estimated")]), {});
  results["18plus"] = { status: "config_error" };
  assert.deepEqual(await build([item("18plus_estimated")]), {});
});

test("an 18+ item consults only the 18plus threshold; verified gives tier2 at the configured Vault level", async () => {
  process.env.VAULT_MIN_LEVEL = "18plus_estimated";
  results["18plus"] = { status: "verified" };
  assert.deepEqual(await build([item("18plus_estimated")]), { tier2: "18plus_estimated" });
  assert.deepEqual(guardCalls, ["18plus"]);
  process.env.VAULT_MIN_LEVEL = "18plus_verified";
  assert.deepEqual(await build([item("18plus_verified")]), { tier2: "18plus_verified" });
});

test("unknown or missing labels are treated as needing the strictest check, never skipped", async () => {
  results["18plus"] = { status: "unauthenticated" };
  assert.deepEqual(await build([item(undefined)]), {});
  assert.ok(guardCalls.includes("18plus"));
});

test("a mixed list consults each needed threshold once", async () => {
  results["16plus"] = { status: "verified" };
  results["18plus"] = { status: "verified" };
  process.env.VAULT_MIN_LEVEL = "18plus_estimated";
  const context = await build([item("none"), item("16plus_estimated"), item("16plus_verified"), item("18plus_estimated")]);
  assert.equal(context.tier2, "18plus_estimated");
  assert.equal(guardCalls.filter((t) => t === "16plus").length, 1);
  assert.equal(guardCalls.filter((t) => t === "18plus").length, 1);
});

test("the builder accepts no request, query or header: it takes only catalog items", async () => {
  const { buildVerificationContext } = await import("./verificationContext.ts");
  assert.equal(buildVerificationContext.length <= 1, true);
});
