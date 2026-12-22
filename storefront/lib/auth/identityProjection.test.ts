/**
 * Tests for identityProjection.ts and identityLabels.ts (pure), per
 * docs/implementation/slice2a-design-note.md Decision 8.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { projectAudience, projectIdentity, projectVerifications, type AudienceInput } from "./identityProjection.ts";
import {
  describeAttemptedThreshold,
  describeClaimHeld,
  describeLastAttemptOutcome,
} from "./identityLabels.ts";

const NS = "https://claims.kitsunekollective.demo/osa/";
const AUD = "https://api.kitsunekollective.demo/community-lounge";
const NOW = 1_000;

function jwt(payload: object): string {
  const enc = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  return `${enc({ alg: "RS256" })}.${enc(payload)}.SIGNATURE`;
}

function input(...tokens: { token: string; expiresAt: number }[]): AudienceInput {
  return { name: "community", audience: AUD, candidates: tokens };
}

const FULL = {
  aud: AUD,
  scope: "read:community_lounge status:community_lounge",
  iat: 900,
  exp: 1_600,
  sub: "auth0|secret-sub",
  email: "a@b.c",
  name: "Real Name",
  [`${NS}acr`]: "urn:x:acr",
  [`${NS}amr`]: ["facliv"],
  [`${NS}ivm`]: [],
  [`${NS}claims`]: { "16plus_estimated": true, "16plus_verified": "yes", "18plus_estimated": 1 },
  [`${NS}verification`]: [
    {
      level: "16plus_estimated",
      method: "selfie",
      provider: "persona",
      verified_at: "2026-10-01T00:00:00Z",
      inquiry_id: "inq_secret",
      template_id: "itmpl_secret",
      verification_types: ["selfie"],
    },
  ],
  [`${NS}last_attempt`]: { threshold: "16plus", outcome: "inconclusive", inquiry_id: "inq_x" },
  [`${NS}unknown`]: "dropped",
};

test("projection exposes only allowlisted fields and drops everything else", () => {
  const view = projectAudience(input({ token: jwt(FULL), expiresAt: 1_600 }), NOW);
  const text = JSON.stringify(view);
  for (const forbidden of ["secret-sub", "a@b.c", "Real Name", "inq_", "itmpl_", "selfie\"]", "SIGNATURE", "dropped", "verification_types"]) {
    assert.equal(text.includes(forbidden), false, forbidden);
  }
  assert.equal(view.status, "present");
  assert.deepEqual(view.scope, ["read:community_lounge", "status:community_lounge"]);
  assert.equal(view.expires_in_s, 600);
  assert.deepEqual(Object.keys(view.osa ?? {}).sort(), ["claims", "last_attempt"]);
  assert.deepEqual(view.osa?.last_attempt, { threshold: "16plus", outcome: "inconclusive" });
});

test("claims are coerced to strict booleans; missing is false", () => {
  const view = projectAudience(input({ token: jwt(FULL), expiresAt: 1_600 }), NOW);
  assert.deepEqual(view.osa?.claims, {
    "16plus_estimated": true,
    "16plus_verified": false,
    "18plus_estimated": false,
    "18plus_verified": false,
  });
});

test("malformed or opaque tokens are not_loaded with only name, audience, status", () => {
  for (const token of ["opaque", "a.b.c", `x.${Buffer.from("[1]").toString("base64url")}.y`]) {
    const view = projectAudience(input({ token, expiresAt: 1_600 }), NOW);
    assert.deepEqual(view, { name: "community", audience: AUD, status: "not_loaded" });
  }
  assert.deepEqual(projectAudience(input(), NOW), { name: "community", audience: AUD, status: "not_loaded" });
});

test("expired token reports expired with expires_in_s clamped at 0", () => {
  const view = projectAudience(input({ token: jwt({ ...FULL, exp: 500 }), expiresAt: 500 }), NOW);
  assert.equal(view.status, "expired");
  assert.equal(view.expires_in_s, 0);
});

test("guards: bad enums are dropped, never passed through", () => {
  const payload = {
    iat: 1,
    exp: 5_000,
    scope: 5,
    [`${NS}last_attempt`]: { threshold: "21plus", outcome: "not_of_age" },
  };
  const view = projectAudience(input({ token: jwt(payload), expiresAt: 5_000 }), NOW);
  assert.equal(view.osa?.last_attempt, null);
  assert.deepEqual(view.scope, []);
});

test("old removed claims (acr, amr, ivm, verification) still present in a live token are ignored", () => {
  const view = projectAudience(input({ token: jwt(FULL), expiresAt: 1_600 }), NOW);
  const text = JSON.stringify(view);
  for (const gone of ["urn:x:acr", "facliv", "acr", "amr", "ivm", "verification", "persona"]) {
    assert.equal(text.includes(gone), false, gone);
  }
});

const GOOD_RECORD = {
  level: "16plus_verified",
  method: "connectid",
  provider: "persona",
  verification_types: ["verification/connect-id"],
  verified_at: "2026-10-01T00:00:00Z",
  inquiry_id: "inq_ABC123",
};

test("projectVerifications keeps exactly the six keys and drops template_id and anything else", () => {
  const out = projectVerifications([{ ...GOOD_RECORD, template_id: "itmpl_x", last_attempt: {}, sub: "auth0|x" }]);
  assert.deepEqual(out, [GOOD_RECORD]);
  assert.equal(JSON.stringify(out).includes("itmpl_x"), false);
});

test("projectVerifications guards: each invalid twin drops the item or field, valid twin passes", () => {
  const dropped = [
    { ...GOOD_RECORD, level: "99plus_verified" },
    { ...GOOD_RECORD, method: "x".repeat(40) },
    { ...GOOD_RECORD, method: "telepathy" },
    { ...GOOD_RECORD, provider: "evil" },
    { ...GOOD_RECORD, verified_at: "2026-10-01" },
    { ...GOOD_RECORD, verified_at: "not a date" },
    "junk",
  ];
  for (const bad of dropped) {
    assert.deepEqual(projectVerifications([bad]), [], JSON.stringify(bad));
  }
  assert.deepEqual(projectVerifications([{ ...GOOD_RECORD, method: "selfie" }]).length, 1);
  const noInquiry = projectVerifications([{ ...GOOD_RECORD, inquiry_id: "bad id" }]);
  assert.equal(noInquiry.length, 1);
  assert.equal("inquiry_id" in noInquiry[0], false);
  const types = projectVerifications([
    { ...GOOD_RECORD, verification_types: ["verification/selfie", "BAD TYPE", "verification/" + "x".repeat(80), 5] },
  ]);
  assert.deepEqual(types[0].verification_types, ["verification/selfie"]);
  const tooMany = projectVerifications([
    { ...GOOD_RECORD, verification_types: Array.from({ length: 9 }, (_, i) => `verification/t${i}`) },
  ]);
  assert.equal(tooMany[0].verification_types.length, 5);
});

test("old four-key records still project: verification_types empty, inquiry_id omitted", () => {
  const old = { level: "16plus_verified", method: "connectid", provider: "persona", verified_at: "2026-10-01T00:00:00Z" };
  const out = projectVerifications([old]);
  assert.deepEqual(out, [{ ...old, verification_types: [] }]);
});

test("projectVerifications caps at 8 and returns [] for absent or non-array input", () => {
  assert.equal(projectVerifications(Array.from({ length: 30 }, () => GOOD_RECORD)).length, 8);
  for (const absent of [undefined, null, "x", 5, {}, []]) {
    assert.deepEqual(projectVerifications(absent), []);
  }
});

test("candidate selection: newer expiresAt wins over an older unverified entry", () => {
  const older = jwt({ ...FULL, iat: 100, exp: 1_200, [`${NS}claims`]: {} });
  const newer = jwt({ ...FULL, iat: 200, exp: 1_800 });
  const view = projectAudience(
    input({ token: older, expiresAt: 1_200 }, { token: newer, expiresAt: 1_800 }),
    NOW,
  );
  assert.equal(view.osa?.claims["16plus_estimated"], true);
  const reversed = projectAudience(
    input({ token: newer, expiresAt: 1_800 }, { token: older, expiresAt: 1_200 }),
    NOW,
  );
  assert.equal(reversed.osa?.claims["16plus_estimated"], true);
});

test("candidate selection: equal expiresAt breaks the tie on higher iat", () => {
  const low = jwt({ ...FULL, iat: 100, exp: 1_500, [`${NS}claims`]: {} });
  const high = jwt({ ...FULL, iat: 300, exp: 1_500 });
  for (const order of [[low, high], [high, low]]) {
    const view = projectAudience(
      input(...order.map((token) => ({ token, expiresAt: 1_500 }))),
      NOW,
    );
    assert.equal(view.iat, 300);
  }
});

const VAULT_AUD = "https://api.kitsunekollective.demo/vault";

function vaultInput(...tokens: { token: string; expiresAt: number }[]): AudienceInput {
  return { name: "vault", audience: VAULT_AUD, candidates: tokens };
}

function tokenWith(iat: number, exp: number, claims: object, extra: object = {}): { token: string; expiresAt: number } {
  return {
    token: jwt({ ...FULL, iat, exp, [`${NS}claims`]: claims, ...extra }),
    expiresAt: exp,
  };
}

test("projectIdentity keeps configured order in tokens", () => {
  const body = projectIdentity([input(), vaultInput()], NOW);
  assert.deepEqual(body.tokens.map((a) => a.name), ["community", "vault"]);
});

test("zero decodable tokens => identity null, tokens still listed as not_loaded", () => {
  const body = projectIdentity([input(), vaultInput({ token: "opaque", expiresAt: 5_000 })], NOW);
  assert.equal(body.identity, null);
  assert.deepEqual(body.tokens.map((t) => t.status), ["not_loaded", "not_loaded"]);
});

test("merge: greatest iat wins, and a stale community token does not outvote a fresher vault token", () => {
  const stale = tokenWith(100, 2_000, {});
  const fresh = tokenWith(500, 2_000, { "16plus_estimated": true });
  const body = projectIdentity([input(stale), vaultInput(fresh)], NOW);
  assert.equal(body.identity?.source, "vault");
  assert.equal(body.identity?.iat, 500);
  assert.equal(body.identity?.osa.claims["16plus_estimated"], true);
});

test("merge: the winner's osa block is taken whole, never a union or field mix", () => {
  const stale = tokenWith(100, 2_000, { "18plus_verified": true }, { [`${NS}last_attempt`]: { threshold: "18plus", outcome: "inconclusive" } });
  const fresh = tokenWith(500, 2_000, { "16plus_estimated": true }, { [`${NS}last_attempt`]: undefined });
  const body = projectIdentity([input(stale), vaultInput(fresh)], NOW);
  assert.deepEqual(body.identity?.osa.claims, {
    "16plus_estimated": true,
    "16plus_verified": false,
    "18plus_estimated": false,
    "18plus_verified": false,
  });
  assert.equal(body.identity?.osa.last_attempt, null);
});

test("merge ties: present beats expired, then community beats vault", () => {
  const expired = tokenWith(300, 500, {});
  const present = tokenWith(300, 2_000, { "16plus_estimated": true });
  let body = projectIdentity([input(expired), vaultInput(present)], NOW);
  assert.equal(body.identity?.source, "vault");
  assert.equal(body.identity?.expired, false);
  const a = tokenWith(300, 2_000, {});
  const b = tokenWith(300, 2_000, {});
  body = projectIdentity([input(a), vaultInput(b)], NOW);
  assert.equal(body.identity?.source, "community");
});

test("expired-only => identity present with expired=true and expires_in_s 0", () => {
  const body = projectIdentity([input(tokenWith(300, 500, {}))], NOW);
  assert.equal(body.identity?.expired, true);
  assert.equal(body.identity?.expires_in_s, 0);
});

test("identity carries only source, expired, iat, exp, expires_in_s and osa", () => {
  const body = projectIdentity([input(tokenWith(300, 2_000, {}))], NOW);
  assert.deepEqual(Object.keys(body.identity ?? {}).sort(), ["exp", "expired", "expires_in_s", "iat", "osa", "source"]);
});

test("forbidden-field scan over the whole merged body", () => {
  const body = projectIdentity([input({ token: jwt(FULL), expiresAt: 1_600 }), vaultInput()], NOW);
  const text = JSON.stringify(body);
  for (const forbidden of ["secret-sub", "a@b.c", "Real Name", "inq_", "itmpl_", "SIGNATURE", "dropped", "verification_types"]) {
    assert.equal(text.includes(forbidden), false, forbidden);
  }
});

test("last_attempt wording: closed mapping, unknown never echoed, neutral", () => {
  assert.equal(describeLastAttemptOutcome("not_of_age"), "Age check not confirmed");
  assert.equal(describeLastAttemptOutcome("inconclusive"), "Age check could not be completed");
  const unknown = describeLastAttemptOutcome("SECRET_VALUE");
  assert.equal(unknown, "Age check could not be completed");
  assert.equal(unknown.includes("SECRET_VALUE"), false);
  assert.equal(describeAttemptedThreshold("16plus"), "Check attempted: 16+");
  assert.equal(describeAttemptedThreshold("18plus"), "Check attempted: 18+");
  assert.equal(describeClaimHeld(true), "Held");
  assert.equal(describeClaimHeld(false), "Not held");
});

test("merge ordering uses iat only: a token with missing/negative/non-finite/far-future iat is excluded from identity but stays in tokens", () => {
  const good = tokenWith(500, 2_000, { "16plus_estimated": true });
  const badIats: unknown[] = [undefined, -5, "7", null, NOW + 10 * 60];
  for (const badIat of badIats) {
    const payload: Record<string, unknown> = { ...FULL, exp: 9_000, [`${NS}claims`]: { "18plus_verified": true } };
    if (badIat === undefined) {
      delete payload.iat;
    } else {
      payload.iat = badIat;
    }
    const bad = { token: jwt(payload), expiresAt: 9_000 };
    const body = projectIdentity([input(good), vaultInput(bad)], NOW);
    assert.equal(body.identity?.source, "community", String(badIat));
    assert.equal(body.tokens[1].status, "present", String(badIat));
    assert.equal(body.tokens[1].osa?.claims["18plus_verified"], true, String(badIat));
  }
});

test("only a token with an invalid iat => identity null, but tokens detail still shown", () => {
  const payload: Record<string, unknown> = { ...FULL, exp: 9_000 };
  delete payload.iat;
  const body = projectIdentity([input({ token: jwt(payload), expiresAt: 9_000 })], NOW);
  assert.equal(body.identity, null);
  assert.equal(body.tokens[0].status, "present");
});

test("iat slightly ahead of server time (within 5 minutes) is still accepted for the merge", () => {
  const body = projectIdentity([input(tokenWith(NOW + 60, 9_000, {}))], NOW);
  assert.notEqual(body.identity, null);
});
