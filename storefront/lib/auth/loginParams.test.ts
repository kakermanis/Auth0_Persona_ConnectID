/**
 * Criterion C: plain login is audience-less and never requests a gated or
 * status scope, so it can never start a Persona inquiry.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { LOGIN_AUTHORIZATION_PARAMETERS } from "./loginParams.ts";

test("login authorizationParameters: scope exactly openid profile email offline_access, no audience", () => {
  assert.deepEqual(LOGIN_AUTHORIZATION_PARAMETERS, { scope: "openid profile email offline_access" });
  assert.equal("audience" in LOGIN_AUTHORIZATION_PARAMETERS, false);
  assert.doesNotMatch(LOGIN_AUTHORIZATION_PARAMETERS.scope, /community_lounge|collectors_vault|status:|read:|write:|access:/);
});

test("lib/auth0.ts passes that constant to the Auth0Client (no inline override)", () => {
  const src = readFileSync(new URL("../auth0.ts", import.meta.url), "utf8");
  assert.match(src, /authorizationParameters:\s*LOGIN_AUTHORIZATION_PARAMETERS/);
  assert.doesNotMatch(src, /audience\s*:/);
});
