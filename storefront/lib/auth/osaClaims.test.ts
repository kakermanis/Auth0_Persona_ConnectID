/**
 * Unit tests for osaClaims.ts (Slice 2a-ii), against
 * docs/slice2a-design-note.md Decision 1 (namespaced claim shape) and
 * docs/solutionArchitecture.md Principle 4 (one-directional hierarchy).
 *
 * Uses constructed fake claim payloads only, per this slice's instruction
 * not to attempt a live Auth0 round-trip — the real tenant/Post-Login
 * Action isn't configured yet.
 *
 * Run with: node --test lib/auth/osaClaims.test.ts
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  hasAtLeast16PlusEstimated,
  OSA_ACR_CLAIM,
  OSA_AMR_CLAIM,
  OSA_CLAIMS_CLAIM,
  OSA_VERIFICATION_CLAIM,
  ACR_16PLUS_ESTIMATED,
} from "./osaClaims.ts";

test("hasAtLeast16PlusEstimated: null/undefined claims (no session) -> false", () => {
  assert.equal(hasAtLeast16PlusEstimated(null), false);
  assert.equal(hasAtLeast16PlusEstimated(undefined), false);
});

test("hasAtLeast16PlusEstimated: token with no osa/claims claim at all -> false (fail closed)", () => {
  assert.equal(hasAtLeast16PlusEstimated({ sub: "auth0|user-1" }), false);
});

test("hasAtLeast16PlusEstimated: full finalized-design payload for 16plus_estimated -> true", () => {
  // Shape per docs/slice2a-design-note.md Decision 1 / Decision 2 step 9.
  const claims = {
    sub: "auth0|user-12345",
    scope: "read:community_lounge write:community_lounge",
    [OSA_ACR_CLAIM]: ACR_16PLUS_ESTIMATED,
    [OSA_AMR_CLAIM]: ["facliv"],
    [OSA_CLAIMS_CLAIM]: {
      "16plus_estimated": true,
      "16plus_verified": false,
      "18plus_verified": false,
    },
    [OSA_VERIFICATION_CLAIM]: {
      "16plus_estimated": {
        trust_framework: "au_osa_2021_part4a",
        time: "2026-09-22T00:00:00.000Z",
        method: "persona_facial",
        provider: "persona",
      },
    },
  };
  assert.equal(hasAtLeast16PlusEstimated(claims), true);
});

test("hasAtLeast16PlusEstimated: osa/claims all false (authenticated, never stepped up) -> false", () => {
  const claims = {
    sub: "auth0|user-12345",
    [OSA_CLAIMS_CLAIM]: {
      "16plus_estimated": false,
      "16plus_verified": false,
      "18plus_verified": false,
    },
  };
  assert.equal(hasAtLeast16PlusEstimated(claims), false);
});

test("hasAtLeast16PlusEstimated: higher tier (16plus_verified) satisfies the 16plus_estimated gate (one-directional hierarchy)", () => {
  const claims = {
    [OSA_CLAIMS_CLAIM]: {
      "16plus_estimated": false,
      "16plus_verified": true,
      "18plus_verified": false,
    },
  };
  assert.equal(hasAtLeast16PlusEstimated(claims), true);
});

test("hasAtLeast16PlusEstimated: highest tier (18plus_verified) also satisfies the 16plus_estimated gate", () => {
  const claims = {
    [OSA_CLAIMS_CLAIM]: {
      "16plus_estimated": false,
      "16plus_verified": false,
      "18plus_verified": true,
    },
  };
  assert.equal(hasAtLeast16PlusEstimated(claims), true);
});

test("hasAtLeast16PlusEstimated: malformed osa/claims (not an object) -> false (fail closed)", () => {
  assert.equal(hasAtLeast16PlusEstimated({ [OSA_CLAIMS_CLAIM]: "not-an-object" }), false);
  assert.equal(hasAtLeast16PlusEstimated({ [OSA_CLAIMS_CLAIM]: null }), false);
  assert.equal(hasAtLeast16PlusEstimated({ [OSA_CLAIMS_CLAIM]: 42 }), false);
});

test("hasAtLeast16PlusEstimated: adversarial truthy-but-not-boolean-true values do not satisfy the gate", () => {
  // Guards against a naive truthiness check (`!!value`) accidentally
  // treating a non-boolean-true claim (e.g. the string "true", or 1) as
  // satisfying the gate — the design note's claim shape is a strict
  // boolean, and this module compares with === true.
  const claims = {
    [OSA_CLAIMS_CLAIM]: {
      "16plus_estimated": "true",
      "16plus_verified": 1,
      "18plus_verified": undefined,
    },
  };
  assert.equal(hasAtLeast16PlusEstimated(claims), false);
});

test("literal acr/amr claim names never satisfy the gate — only the namespaced claim counts", () => {
  // Regression guard for Decision 1's core point: acr/amr are Auth0-reserved
  // and never set literally. A payload that (incorrectly) carries a literal
  // acr/amr but no namespaced osa/claims must still resolve to false.
  const claims = {
    acr: ACR_16PLUS_ESTIMATED,
    amr: ["facliv"],
  };
  assert.equal(hasAtLeast16PlusEstimated(claims), false);
});
