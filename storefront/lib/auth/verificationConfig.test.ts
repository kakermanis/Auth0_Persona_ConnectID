/**
 * Tests for verificationConfig.ts: the pure per-level guard config registry
 * (docs/implementation/slice2a-design-note.md Decision 1 "Consumer check", Decision 3
 * THRESHOLDS; docs/implementation/slice2a-ii-test-plan.md Seam 4 config validation).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  LEVEL_NAMES,
  resolveGateConfig,
  buildTokenRequestScope,
} from "./verificationConfig.ts";

test("16plus config: community audience, gated + status scopes, requires 16plus_estimated regardless of env", () => {
  for (const env of [{}, { VAULT_MIN_LEVEL: "garbage" }]) {
    const r = resolveGateConfig("16plus", env);
    assert.equal(r.ok, true);
    if (!r.ok) return;
    assert.equal(r.config.audience, "https://api.kitsunekollective.demo/community-lounge");
    assert.deepEqual(r.config.gatedScopes, ["read:community_lounge", "write:community_lounge"]);
    assert.equal(r.config.statusScope, "status:community_lounge");
    assert.equal(r.config.requiredClaim, "16plus_estimated");
    assert.equal(r.config.threshold, "16plus");
    assert.equal(r.config.route, "/community");
  }
});

test("18plus config: vault audience and scopes; requiredClaim comes from VAULT_MIN_LEVEL", () => {
  const r = resolveGateConfig("18plus", { VAULT_MIN_LEVEL: "18plus_estimated" });
  assert.equal(r.ok, true);
  if (!r.ok) return;
  assert.equal(r.config.audience, "https://api.kitsunekollective.demo/vault");
  assert.deepEqual(r.config.gatedScopes, ["access:collectors_vault"]);
  assert.equal(r.config.statusScope, "status:collectors_vault");
  assert.equal(r.config.requiredClaim, "18plus_estimated");
});

test("18plus: every one of the four valid level names is accepted", () => {
  assert.equal(LEVEL_NAMES.length, 4);
  for (const level of LEVEL_NAMES) {
    const r = resolveGateConfig("18plus", { VAULT_MIN_LEVEL: level });
    assert.equal(r.ok, true, level);
    if (r.ok) assert.equal(r.config.requiredClaim, level);
  }
});

test("18plus: missing, empty, wrong-case, unknown or padded VAULT_MIN_LEVEL fails closed", () => {
  for (const v of [undefined, "", "18PLUS_ESTIMATED", "21plus_verified", " 18plus_estimated", "18plus", "true"]) {
    const r = resolveGateConfig("18plus", v === undefined ? {} : { VAULT_MIN_LEVEL: v });
    assert.equal(r.ok, false, String(v));
  }
});

test("buildTokenRequestScope: gated scopes plus the status scope", () => {
  const r = resolveGateConfig("16plus", {});
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.equal(
    buildTokenRequestScope(r.config),
    "read:community_lounge write:community_lounge status:community_lounge",
  );
});
