/**
 * Pure tests for the Demo Reset metadata edits (no network, no SDK).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildPatch, removeLevels } from "./removeLevels.ts";

const REC_16 = { level: "16plus_estimated", provider: "persona", method: "selfie", verified_at: "2026-10-01T00:00:00Z" };
const REC_16V = { level: "16plus_verified", provider: "persona", method: "connectid", verified_at: "2026-10-01T00:00:00Z" };
const REC_18 = { level: "18plus_estimated", provider: "persona", method: "selfie", verified_at: "2026-10-02T00:00:00Z" };
const REC_18V = { level: "18plus_verified", provider: "persona", method: "connectid", verified_at: "2026-10-02T00:00:00Z" };

test("16 with only a 16+ record removes it and the result is null", () => {
  const result = removeLevels({ verifications: [REC_16] }, "16plus");
  assert.equal(result.osa, null);
  assert.equal(result.removed, 1);
  assert.equal(result.changed, true);
});

test("16 with 16+ and 18+ keeps only the 18+ record", () => {
  const result = removeLevels({ verifications: [REC_16, REC_16V, REC_18] }, "16plus");
  assert.deepEqual(result.osa, { verifications: [REC_18] });
  assert.equal(result.removed, 2);
});

test("18 with both removes both 18+ levels and keeps the 16+ record", () => {
  const result = removeLevels({ verifications: [REC_16, REC_18, REC_18V] }, "18plus");
  assert.deepEqual(result.osa, { verifications: [REC_16] });
  assert.equal(result.removed, 2);
});

test("last_attempts: only the matching threshold key is dropped", () => {
  const osa = {
    verifications: [REC_16],
    last_attempts: { "16plus": { outcome: "inconclusive" }, "18plus": { outcome: "not_of_age" } },
  };
  const result = removeLevels(osa, "18plus");
  assert.deepEqual(result.osa, { verifications: [REC_16], last_attempts: { "16plus": { outcome: "inconclusive" } } });
  assert.equal(result.removed, 0);
  assert.equal(result.changed, true);
});

test("a last attempt alone is removed and counts as a change with zero records removed", () => {
  const result = removeLevels({ last_attempts: { "16plus": { outcome: "inconclusive" } } }, "16plus");
  assert.equal(result.osa, null);
  assert.equal(result.removed, 0);
  assert.equal(result.changed, true);
});

test("nothing to remove reports no change", () => {
  const osa = { verifications: [REC_18] };
  const result = removeLevels(osa, "16plus");
  assert.equal(result.changed, false);
  assert.equal(result.removed, 0);
});

test("missing or non-object osa is unchanged and never throws", () => {
  for (const osa of [undefined, null, "x", 7, [], [REC_16]]) {
    const result = removeLevels(osa, "16plus");
    assert.equal(result.changed, false);
    assert.equal(result.removed, 0);
  }
});

test("unknown extra keys are preserved, and keep the object non-null", () => {
  const result = removeLevels({ verifications: [REC_16], note: "keep", last_attempts: {} }, "16plus");
  assert.deepEqual(result.osa, { verifications: [], note: "keep", last_attempts: {} });
  assert.equal(result.removed, 1);
});

test("entries that are not objects, or have no level, are kept", () => {
  const result = removeLevels({ verifications: ["junk", null, { foo: 1 }, REC_16] }, "16plus");
  assert.deepEqual(result.osa, { verifications: ["junk", null, { foo: 1 }] });
  assert.equal(result.removed, 1);
});

test("the input object is not mutated", () => {
  const osa = { verifications: [REC_16, REC_18], last_attempts: { "16plus": { outcome: "inconclusive" } } };
  const copy = structuredClone(osa);
  removeLevels(osa, "16plus");
  assert.deepEqual(osa, copy);
});

test("buildPatch all sends osa null without needing the current record", () => {
  assert.deepEqual(buildPatch("all", undefined), { patch: { app_metadata: { osa: null } }, removed: null });
});

test("buildPatch 16 sends the reduced osa; 18 on a record without 18+ skips the patch", () => {
  const current = { verifications: [REC_16, REC_18] };
  assert.deepEqual(buildPatch("16", current), { patch: { app_metadata: { osa: { verifications: [REC_18] } } }, removed: 1 });
  assert.deepEqual(buildPatch("18", { verifications: [REC_16] }), { patch: null, removed: 0 });
});

test("buildPatch 18 leaving nothing sends osa null", () => {
  assert.deepEqual(buildPatch("18", { verifications: [REC_18] }), { patch: { app_metadata: { osa: null } }, removed: 1 });
});
