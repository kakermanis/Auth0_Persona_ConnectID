/**
 * Unit tests for session.ts#resolveVerification (Slice 2a-ii level-
 * parameterised route guard), against docs/implementation/slice2a-design-note.md
 * Decisions 1-2 and docs/implementation/slice2a-ii-test-plan.md Seam 4.
 *
 * Mocks the Auth0 SDK client (lib/auth0.ts) via node:test mock.module.
 * Token payloads are unsigned fakes: signature verification is a DEFERRED,
 * accepted gap (criterion F).
 *
 * Run via `npm test` (see package.json).
 */
import { test, mock, before, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { OSA_CLAIMS_CLAIM, OSA_LAST_ATTEMPT_CLAIM } from "./osaClaims.ts";

const OSA_NS = "https://claims.kitsunekollective.demo/osa/";
const COMMUNITY_AUD = "https://api.kitsunekollective.demo/community-lounge";
const VAULT_AUD = "https://api.kitsunekollective.demo/vault";
const COMMUNITY_SCOPE = "openid profile email offline_access status:community_lounge read:community_lounge write:community_lounge";
const VAULT_SCOPE = "openid profile email offline_access status:collectors_vault access:collectors_vault";

const ALL_FALSE = { "16plus_estimated": false, "16plus_verified": false, "18plus_estimated": false, "18plus_verified": false };
const CLOSURE = {
  "16plus_estimated": { ...ALL_FALSE, "16plus_estimated": true },
  "16plus_verified": { ...ALL_FALSE, "16plus_estimated": true, "16plus_verified": true },
  "18plus_estimated": { ...ALL_FALSE, "16plus_estimated": true, "18plus_estimated": true },
  "18plus_verified": { "16plus_estimated": true, "16plus_verified": true, "18plus_estimated": true, "18plus_verified": true },
};

let mockSession: { user: { sub: string } } | null = null;
let getAccessTokenCalls: unknown[] = [];
let mockGetAccessToken: (opts: unknown) => Promise<{ token: string }> = async () => {
  throw new Error("mockGetAccessToken not configured");
};

before(() => {
  mock.module("@/lib/auth0", {
    namedExports: {
      auth0: {
        getSession: async () => mockSession,
        getAccessToken: async (opts: unknown) => {
          getAccessTokenCalls.push(opts);
          return mockGetAccessToken(opts);
        },
      },
    },
  });
});

let errorSpy: ReturnType<typeof mock.method>;
const savedEnv = process.env.VAULT_MIN_LEVEL;
beforeEach(() => {
  mockSession = { user: { sub: "auth0|user-secret-id" } };
  getAccessTokenCalls = [];
  mockGetAccessToken = async () => {
    throw new Error("mockGetAccessToken not configured");
  };
  process.env.VAULT_MIN_LEVEL = "18plus_estimated";
  errorSpy = mock.method(console, "error", () => {});
});
afterEach(() => {
  errorSpy.mock.restore();
  if (savedEnv === undefined) delete process.env.VAULT_MIN_LEVEL;
  else process.env.VAULT_MIN_LEVEL = savedEnv;
});

function fakeJwt(payload: object): string {
  const header = Buffer.from(JSON.stringify({ alg: "none" })).toString("base64url");
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${header}.${body}.`;
}

function communityToken(claims: unknown, extra: Record<string, unknown> = {}) {
  return fakeJwt({ sub: "auth0|u", aud: COMMUNITY_AUD, scope: COMMUNITY_SCOPE, [OSA_CLAIMS_CLAIM]: claims, ...extra });
}
function vaultToken(claims: unknown, extra: Record<string, unknown> = {}) {
  return fakeJwt({ sub: "auth0|u", aud: VAULT_AUD, scope: VAULT_SCOPE, [OSA_CLAIMS_CLAIM]: claims, ...extra });
}
async function guard(level: "16plus" | "18plus") {
  const { resolveVerification } = await import("./session.ts");
  return resolveVerification(level);
}
const UNVERIFIED = { status: "unverified", lastAttempt: null };

// ---- granted / session ----

test("no session -> unauthenticated, and no token is requested", async () => {
  mockSession = null;
  assert.deepEqual(await guard("16plus"), { status: "unauthenticated" });
  assert.equal(getAccessTokenCalls.length, 0);
});

test("16plus: aud + scope + claim true -> verified", async () => {
  mockGetAccessToken = async () => ({ token: communityToken(CLOSURE["16plus_estimated"]) });
  assert.deepEqual(await guard("16plus"), { status: "verified" });
});

test("16plus: every minted closure payload verifies Community, including 18plus_estimated-only", async () => {
  for (const [held, claims] of Object.entries(CLOSURE)) {
    mockGetAccessToken = async () => ({ token: communityToken(claims) });
    assert.deepEqual(await guard("16plus"), { status: "verified" }, held);
  }
});

// ---- lazy acquisition arguments ----

test("lazy acquisition: Community requests its audience with gated + status scopes", async () => {
  mockGetAccessToken = async () => ({ token: communityToken(ALL_FALSE) });
  await guard("16plus");
  assert.equal(getAccessTokenCalls.length, 1);
  assert.deepEqual(getAccessTokenCalls[0], {
    audience: COMMUNITY_AUD,
    scope: "read:community_lounge write:community_lounge status:community_lounge",
  });
});

test("lazy acquisition: Vault requests its own audience with gated + status scopes", async () => {
  mockGetAccessToken = async () => ({ token: vaultToken(ALL_FALSE) });
  await guard("18plus");
  assert.deepEqual(getAccessTokenCalls[0], {
    audience: VAULT_AUD,
    scope: "access:collectors_vault status:collectors_vault",
  });
});

test("token obtainable with gated scope withheld and claims false -> unverified, not an error", async () => {
  mockGetAccessToken = async () => ({
    token: communityToken(ALL_FALSE, { scope: "openid profile email offline_access status:community_lounge" }),
  });
  assert.deepEqual(await guard("16plus"), UNVERIFIED);
});

// ---- denied: missing OR false identical, fail closed ----

test("missing osa/claims, missing entry, false, null, truthy non-boolean, non-object -> identical unverified", async () => {
  const claimsCases: unknown[] = [
    undefined,
    {},
    ALL_FALSE,
    { "16plus_estimated": null },
    { "16plus_estimated": "true" },
    { "16plus_estimated": 1 },
    "nope",
    null,
    [],
  ];
  for (const c of claimsCases) {
    mockGetAccessToken = async () => ({ token: communityToken(c) });
    assert.deepEqual(await guard("16plus"), UNVERIFIED, JSON.stringify(c));
  }
});

test("opaque / malformed / non-JSON token, thrown getAccessToken, empty payload -> unverified, no error surfaced", async () => {
  for (const token of ["opaque-token", "a.b", "a.%%%.c", `x.${Buffer.from("[]").toString("base64url")}.y`, `x.${Buffer.from("null").toString("base64url")}.y`]) {
    mockGetAccessToken = async () => ({ token });
    assert.deepEqual(await guard("16plus"), UNVERIFIED, token);
  }
  mockGetAccessToken = async () => {
    throw new Error("audience not configured");
  };
  assert.deepEqual(await guard("16plus"), UNVERIFIED);
});

test("three factors: each failing alone yields unverified", async () => {
  const good = CLOSURE["16plus_estimated"];
  // wrong aud
  mockGetAccessToken = async () => ({ token: communityToken(good, { aud: VAULT_AUD }) });
  assert.deepEqual(await guard("16plus"), UNVERIFIED);
  // missing aud
  mockGetAccessToken = async () => ({ token: communityToken(good, { aud: undefined }) });
  assert.deepEqual(await guard("16plus"), UNVERIFIED);
  // gated scope withheld but claim true
  mockGetAccessToken = async () => ({ token: communityToken(good, { scope: "openid status:community_lounge" }) });
  assert.deepEqual(await guard("16plus"), UNVERIFIED);
  // non-string scope
  mockGetAccessToken = async () => ({ token: communityToken(good, { scope: ["read:community_lounge"] }) });
  assert.deepEqual(await guard("16plus"), UNVERIFIED);
  // gated scope present but claim false
  mockGetAccessToken = async () => ({ token: communityToken(ALL_FALSE) });
  assert.deepEqual(await guard("16plus"), UNVERIFIED);
});

test("scope must match as a whole token, not a substring", async () => {
  mockGetAccessToken = async () => ({
    token: communityToken(CLOSURE["16plus_estimated"], { scope: "xread:community_lounge_extra" }),
  });
  assert.deepEqual(await guard("16plus"), UNVERIFIED);
});

test("aud may be an array containing the audience", async () => {
  mockGetAccessToken = async () => ({
    token: communityToken(CLOSURE["16plus_estimated"], { aud: [COMMUNITY_AUD, "https://x.auth0.com/userinfo"] }),
  });
  assert.deepEqual(await guard("16plus"), { status: "verified" });
});

test("cross-audience: a Vault token with 18+ true does not satisfy Community, and vice versa", async () => {
  mockGetAccessToken = async () => ({ token: vaultToken(CLOSURE["18plus_verified"]) });
  assert.deepEqual(await guard("16plus"), UNVERIFIED);
  mockGetAccessToken = async () => ({ token: communityToken(CLOSURE["18plus_verified"]) });
  assert.deepEqual(await guard("18plus"), UNVERIFIED);
});

test("no consumer-side hierarchy: higher boolean alone does not satisfy; provenance/method/last_attempt claims never satisfy", async () => {
  mockGetAccessToken = async () => ({ token: communityToken({ ...ALL_FALSE, "18plus_verified": true }) });
  assert.deepEqual(await guard("16plus"), UNVERIFIED);

  mockGetAccessToken = async () => ({
    token: communityToken(ALL_FALSE, {
      acr: "urn:kitsunekollective:au:osa:2021:part4a:16plus:estimated",
      amr: ["facliv"],
      [`${OSA_NS}acr`]: "urn:kitsunekollective:au:osa:2021:part9:18plus:verified",
      [`${OSA_NS}amr`]: ["facliv"],
      [`${OSA_NS}ivm`]: ["phy"],
    }),
  });
  assert.deepEqual(await guard("16plus"), UNVERIFIED);
});

test("method claims never change the result for identical osa/claims", async () => {
  const claims = CLOSURE["16plus_verified"];
  const results = [];
  for (const m of [{ [`${OSA_NS}amr`]: ["facliv"] }, { [`${OSA_NS}ivm`]: ["connectid"] }, { [`${OSA_NS}ivm`]: ["phy"] }, {}]) {
    mockGetAccessToken = async () => ({ token: communityToken(claims, m) });
    results.push(await guard("16plus"));
  }
  for (const r of results) assert.deepEqual(r, { status: "verified" });
});

// ---- last_attempt routing hint ----

test("last_attempt is a routing hint only for the requested threshold", async () => {
  mockGetAccessToken = async () => ({
    token: communityToken(ALL_FALSE, { [OSA_LAST_ATTEMPT_CLAIM]: { threshold: "16plus", outcome: "not_of_age" } }),
  });
  assert.deepEqual(await guard("16plus"), { status: "unverified", lastAttempt: "not_of_age" });

  mockGetAccessToken = async () => ({
    token: communityToken(ALL_FALSE, { [OSA_LAST_ATTEMPT_CLAIM]: { threshold: "16plus", outcome: "inconclusive" } }),
  });
  assert.deepEqual(await guard("16plus"), { status: "unverified", lastAttempt: "inconclusive" });

  mockGetAccessToken = async () => ({
    token: communityToken(ALL_FALSE, { [OSA_LAST_ATTEMPT_CLAIM]: { threshold: "18plus", outcome: "not_of_age" } }),
  });
  assert.deepEqual(await guard("16plus"), UNVERIFIED);
});

test("last_attempt never verifies and is not surfaced when verified", async () => {
  mockGetAccessToken = async () => ({
    token: communityToken(CLOSURE["16plus_estimated"], { [OSA_LAST_ATTEMPT_CLAIM]: { threshold: "16plus", outcome: "not_of_age" } }),
  });
  assert.deepEqual(await guard("16plus"), { status: "verified" });
});

// ---- Vault via VAULT_MIN_LEVEL ----

test("18plus with VAULT_MIN_LEVEL=18plus_estimated: 18e and 18v verify; 16v-only and 16e-only do not", async () => {
  for (const [held, expected] of [
    ["18plus_estimated", "verified"],
    ["18plus_verified", "verified"],
    ["16plus_verified", "unverified"],
    ["16plus_estimated", "unverified"],
  ] as const) {
    mockGetAccessToken = async () => ({ token: vaultToken(CLOSURE[held]) });
    assert.equal((await guard("18plus")).status, expected, held);
  }
});

test("config flexibility: VAULT_MIN_LEVEL=18plus_verified rejects an 18plus_estimated holder, accepts 18plus_verified", async () => {
  process.env.VAULT_MIN_LEVEL = "18plus_verified";
  mockGetAccessToken = async () => ({ token: vaultToken(CLOSURE["18plus_estimated"]) });
  assert.equal((await guard("18plus")).status, "unverified");
  mockGetAccessToken = async () => ({ token: vaultToken(CLOSURE["18plus_verified"]) });
  assert.equal((await guard("18plus")).status, "verified");
});

test("VAULT_MIN_LEVEL missing or unrecognised: deny everyone (even 18plus_verified), no token request, config error logged with no user data", async () => {
  for (const v of [undefined, "", "21plus_verified", "18PLUS_ESTIMATED"]) {
    errorSpy.mock.resetCalls();
    getAccessTokenCalls = [];
    if (v === undefined) delete process.env.VAULT_MIN_LEVEL;
    else process.env.VAULT_MIN_LEVEL = v;
    mockGetAccessToken = async () => ({ token: vaultToken(CLOSURE["18plus_verified"]) });
    assert.deepEqual(await guard("18plus"), { status: "config_error" }, String(v));
    assert.equal(getAccessTokenCalls.length, 0);
    assert.equal(errorSpy.mock.callCount(), 1);
    const logged = JSON.stringify(errorSpy.mock.calls.map((c) => c.arguments));
    assert.match(logged, /VAULT_MIN_LEVEL/);
    for (const forbidden of ["user-secret-id", "auth0|", "18plus_verified", "token", "email"]) {
      assert.equal(logged.includes(forbidden), false, `log leaked ${forbidden}`);
    }
  }
});

test("VAULT_MIN_LEVEL config error also applies to an unauthenticated visitor (no redirect-to-login path)", async () => {
  delete process.env.VAULT_MIN_LEVEL;
  mockSession = null;
  assert.deepEqual(await guard("18plus"), { status: "config_error" });
});

test("each valid VAULT_MIN_LEVEL value: no config error logged, sufficient holder verifies, insufficient is unverified", async () => {
  const sufficient: Record<string, keyof typeof CLOSURE> = {
    "16plus_estimated": "16plus_estimated",
    "16plus_verified": "16plus_verified",
    "18plus_estimated": "18plus_estimated",
    "18plus_verified": "18plus_verified",
  };
  for (const [level, holder] of Object.entries(sufficient)) {
    process.env.VAULT_MIN_LEVEL = level;
    errorSpy.mock.resetCalls();
    mockGetAccessToken = async () => ({ token: vaultToken(CLOSURE[holder]) });
    assert.equal((await guard("18plus")).status, "verified", level);
    mockGetAccessToken = async () => ({ token: vaultToken(ALL_FALSE) });
    assert.equal((await guard("18plus")).status, "unverified", level);
    assert.equal(errorSpy.mock.callCount(), 0, level);
  }
});

test("Community guard is unaffected by a bad VAULT_MIN_LEVEL", async () => {
  process.env.VAULT_MIN_LEVEL = "garbage";
  mockGetAccessToken = async () => ({ token: communityToken(CLOSURE["16plus_estimated"]) });
  assert.deepEqual(await guard("16plus"), { status: "verified" });
});
