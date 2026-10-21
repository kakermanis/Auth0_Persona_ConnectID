/**
 * Tests for gatedPage.ts: pure page selection (Seam 5) and the step-up
 * login href (Principle 6, design note Decision 2 end-to-end step 3).
 * Page (ii) is NOT built (compliance condition): not_of_age is served the
 * neutral page (iii) until a failing run has been observed.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { selectGatedPage, buildStepUpLoginHref } from "./gatedPage.ts";
import { resolveGateConfig } from "./verificationConfig.ts";

test("verified -> content", () => {
  assert.equal(selectGatedPage({ status: "verified" }), "content");
});

test("unauthenticated and unverified-without-attempt -> page (i)", () => {
  assert.equal(selectGatedPage({ status: "unauthenticated" }), "interstitial");
  assert.equal(selectGatedPage({ status: "unverified", lastAttempt: null }), "interstitial");
});

test("inconclusive -> page (iii) retry", () => {
  assert.equal(selectGatedPage({ status: "unverified", lastAttempt: "inconclusive" }), "retry");
});

test("not_of_age -> neutral retry (page (ii) unbuilt), never a distinct page", () => {
  assert.equal(selectGatedPage({ status: "unverified", lastAttempt: "not_of_age" }), "retry");
});

test("config_error -> unavailable (no interstitial, so no path to Persona)", () => {
  assert.equal(selectGatedPage({ status: "config_error" }), "unavailable");
});

test("buildStepUpLoginHref: exact SDK login URL, no prompt/acr_values, no outcome", () => {
  const r = resolveGateConfig("16plus", {});
  assert.ok(r.ok);
  if (!r.ok) return;
  const href = buildStepUpLoginHref(r.config);
  assert.ok(href.startsWith("/auth/login?"));
  const p = new URL(href, "http://x").searchParams;
  assert.equal(p.get("returnTo"), "/community");
  assert.equal(p.get("audience"), "https://api.kitsunekollective.demo/community-lounge");
  assert.equal(p.get("scope"), "openid profile offline_access read:community_lounge write:community_lounge");
  assert.equal(p.has("prompt"), false);
  assert.equal(p.has("acr_values"), false);
  assert.deepEqual([...p.keys()].sort(), ["audience", "returnTo", "scope"]);
});
