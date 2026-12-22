/**
 * Unit tests for osaClaims.ts (Slice 2a-ii), against
 * docs/implementation/slice2a-design-note.md Decision 1 (four booleans, token already
 * carries the closure) and docs/implementation/slice2a-ii-test-plan.md Seam 4 / section 6.
 *
 * The consumer does NOT re-derive hierarchy: hasLevelClaim reads exactly
 * osa/claims[level] === true.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  hasLevelClaim,
  readLastAttemptOutcome,
  OSA_CLAIMS_CLAIM,
  OSA_LAST_ATTEMPT_CLAIM,
} from "./osaClaims.ts";

const OSA_NS = "https://claims.kitsunekollective.demo/osa/";
const ALL_FALSE = { "16plus_estimated": false, "16plus_verified": false, "18plus_estimated": false, "18plus_verified": false };
// Payloads as minted (closure applied by the Action), per Decision 1 table.
const CLOSURE = {
  "16plus_estimated": { ...ALL_FALSE, "16plus_estimated": true },
  "16plus_verified": { ...ALL_FALSE, "16plus_estimated": true, "16plus_verified": true },
  "18plus_estimated": { ...ALL_FALSE, "16plus_estimated": true, "18plus_estimated": true },
  "18plus_verified": { "16plus_estimated": true, "16plus_verified": true, "18plus_estimated": true, "18plus_verified": true },
};

test("hasLevelClaim: null/undefined payload -> false", () => {
  assert.equal(hasLevelClaim(null, "16plus_estimated"), false);
  assert.equal(hasLevelClaim(undefined, "16plus_estimated"), false);
});

test("hasLevelClaim: missing osa/claims and all-false are identical (false)", () => {
  assert.equal(hasLevelClaim({ sub: "a" }, "16plus_estimated"), false);
  assert.equal(hasLevelClaim({ [OSA_CLAIMS_CLAIM]: ALL_FALSE }, "16plus_estimated"), false);
});

test("hasLevelClaim: every minted closure payload satisfies 16plus_estimated", () => {
  for (const [held, claims] of Object.entries(CLOSURE)) {
    assert.equal(hasLevelClaim({ [OSA_CLAIMS_CLAIM]: claims }, "16plus_estimated"), true, held);
  }
});

test("hasLevelClaim: incomparable levels are not inferred (16plus_verified vs 18plus_estimated)", () => {
  assert.equal(hasLevelClaim({ [OSA_CLAIMS_CLAIM]: CLOSURE["16plus_verified"] }, "18plus_estimated"), false);
  assert.equal(hasLevelClaim({ [OSA_CLAIMS_CLAIM]: CLOSURE["18plus_estimated"] }, "16plus_verified"), false);
});

test("hasLevelClaim: no consumer-side hierarchy - a higher boolean alone does not satisfy a lower level", () => {
  const handBuilt = { ...ALL_FALSE, "18plus_verified": true };
  assert.equal(hasLevelClaim({ [OSA_CLAIMS_CLAIM]: handBuilt }, "16plus_estimated"), false);
  assert.equal(hasLevelClaim({ [OSA_CLAIMS_CLAIM]: handBuilt }, "18plus_estimated"), false);
  assert.equal(hasLevelClaim({ [OSA_CLAIMS_CLAIM]: handBuilt }, "18plus_verified"), true);
});

test("hasLevelClaim: malformed osa/claims (not an object) -> false", () => {
  for (const bad of ["not-an-object", null, 42, [], true]) {
    assert.equal(hasLevelClaim({ [OSA_CLAIMS_CLAIM]: bad }, "16plus_estimated"), false);
  }
});

test("hasLevelClaim: truthy-but-not-boolean-true values do not satisfy", () => {
  for (const v of ["true", 1, {}, [true]]) {
    assert.equal(hasLevelClaim({ [OSA_CLAIMS_CLAIM]: { "16plus_estimated": v } }, "16plus_estimated"), false);
  }
});

test("literal acr/amr, provenance, method and last_attempt claims never satisfy the gate", () => {
  const payload = {
    acr: "urn:kitsunekollective:au:osa:2021:part4a:16plus:estimated",
    amr: ["facliv"],
    [`${OSA_NS}acr`]: "urn:kitsunekollective:au:osa:2021:part9:18plus:verified",
    [`${OSA_NS}amr`]: ["facliv"],
    [`${OSA_NS}ivm`]: ["phy"],
    [`${OSA_NS}verification`]: [{ level: "18plus_verified", method: "connectid" }],
    [OSA_LAST_ATTEMPT_CLAIM]: { threshold: "16plus", outcome: "inconclusive" },
    [OSA_CLAIMS_CLAIM]: ALL_FALSE,
  };
  for (const level of ["16plus_estimated", "16plus_verified", "18plus_estimated", "18plus_verified"] as const) {
    assert.equal(hasLevelClaim(payload, level), false, level);
  }
});

test("readLastAttemptOutcome: returns outcome only for the requested threshold", () => {
  const p = { [OSA_LAST_ATTEMPT_CLAIM]: { threshold: "16plus", outcome: "not_of_age" } };
  assert.equal(readLastAttemptOutcome(p, "16plus"), "not_of_age");
  assert.equal(readLastAttemptOutcome(p, "18plus"), null);
  const q = { [OSA_LAST_ATTEMPT_CLAIM]: { threshold: "16plus", outcome: "inconclusive" } };
  assert.equal(readLastAttemptOutcome(q, "16plus"), "inconclusive");
});

test("readLastAttemptOutcome: absent, malformed or unknown values -> null", () => {
  assert.equal(readLastAttemptOutcome(null, "16plus"), null);
  assert.equal(readLastAttemptOutcome({}, "16plus"), null);
  for (const bad of ["x", 1, null, [], { threshold: "16plus" }, { threshold: "16plus", outcome: "too_young" }]) {
    assert.equal(readLastAttemptOutcome({ [OSA_LAST_ATTEMPT_CLAIM]: bad }, "16plus"), null);
  }
});
