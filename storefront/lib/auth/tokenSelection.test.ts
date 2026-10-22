/**
 * Tests for the shared per-audience candidate selector used by both the
 * projection and the Decoded Tokens route, so the revealed string and the
 * projected claims can never come from different cache entries.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { pickBestCandidate } from "./tokenSelection.ts";
import { projectAudience } from "./identityProjection.ts";

function jwt(payload: object): string {
  const enc = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  return `${enc({ alg: "RS256" })}.${enc(payload)}.sig`;
}

const AUD = "https://api.kitsunekollective.demo/community-lounge";

test("greatest expiresAt wins; equal expiresAt breaks on iat; opaque candidates are skipped", () => {
  const older = { token: jwt({ iat: 100, exp: 1_200 }), expiresAt: 1_200 };
  const newer = { token: jwt({ iat: 200, exp: 1_800 }), expiresAt: 1_800 };
  assert.equal(pickBestCandidate([older, newer])?.token, newer.token);
  assert.equal(pickBestCandidate([newer, older])?.token, newer.token);
  const low = { token: jwt({ iat: 100, exp: 1_500 }), expiresAt: 1_500 };
  const high = { token: jwt({ iat: 300, exp: 1_500 }), expiresAt: 1_500 };
  assert.equal(pickBestCandidate([low, high])?.token, high.token);
  assert.equal(pickBestCandidate([{ token: "opaque", expiresAt: 9_999 }, older])?.token, older.token);
  assert.equal(pickBestCandidate([]), null);
});

test("projection and the selector pick the same entry for two entries on one audience", () => {
  const older = { token: jwt({ iat: 100, exp: 1_200 }), expiresAt: 1_200 };
  const newer = { token: jwt({ iat: 200, exp: 1_800 }), expiresAt: 1_800 };
  const picked = pickBestCandidate([older, newer]);
  const view = projectAudience({ name: "community", audience: AUD, candidates: [older, newer] }, 1_000);
  assert.equal(view.iat, 200);
  assert.equal(view.exp, 1_800);
  assert.equal(picked?.exp, view.exp);
});
