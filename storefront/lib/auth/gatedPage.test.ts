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
import { tokenOptionsFor } from "./gatedRefresh.ts";
import { LOGIN_AUTHORIZATION_PARAMETERS } from "./loginParams.ts";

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
  assert.equal(
    p.get("scope"),
    "openid profile email offline_access read:community_lounge write:community_lounge status:community_lounge",
  );
  assert.equal(p.has("prompt"), false);
  assert.equal(p.has("acr_values"), false);
  assert.deepEqual([...p.keys()].sort(), ["audience", "returnTo", "scope"]);
});

// The SDK reuses the callback token only if the login scope covers what
// getAccessToken later merges (global scopes + the guard's scope). A
// shortfall makes it discard the token and refresh instead.
for (const threshold of ["16plus", "18plus"] as const) {
  test(`step-up href for ${threshold}: scope is a superset of the guard's merged scope, same audience`, () => {
    const r = resolveGateConfig(threshold, { VAULT_MIN_LEVEL: "18plus_estimated" });
    assert.ok(r.ok);
    if (!r.ok) return;
    const p = new URL(buildStepUpLoginHref(r.config), "http://x").searchParams;
    const requested = (p.get("scope") ?? "").split(" ");
    const guard = tokenOptionsFor(r.config);
    const merged = [...LOGIN_AUTHORIZATION_PARAMETERS.scope.split(" "), ...guard.scope.split(" ")];
    for (const scope of merged) {
      assert.ok(requested.includes(scope), `missing ${scope}`);
    }
    assert.equal(p.get("audience"), guard.audience);
  });
}
