/**
 * Tests for the single client-side boundary that parses GET /api/identity
 * and GET /api/identity/tokens. A malformed or older-shaped response must
 * never produce a half-built loaded state that can crash the header.
 */
import { test, mock, afterEach } from "node:test";
import assert from "node:assert/strict";
import { loadIdentity, loadDecodedTokens } from "./identityClient.ts";

const CLAIMS = { "16plus_estimated": true, "16plus_verified": false, "18plus_estimated": false, "18plus_verified": false };
const IDENTITY = { source: "community", expired: false, iat: 1, exp: 2, expires_in_s: 60, osa: { claims: CLAIMS, last_attempt: null } };
const TOKEN = { name: "community", audience: "a", status: "present", scope: ["s"], iat: 1, exp: 2, expires_in_s: 60 };
const RECORD = { level: "16plus_verified", method: "connectid", provider: "persona", verification_types: [], verified_at: "2026-10-01T00:00:00Z" };

function stubFetch(status: number, body: unknown) {
  mock.method(globalThis, "fetch", async () => new Response(JSON.stringify(body), { status }));
}

afterEach(() => {
  mock.restoreAll();
});

test("a good body becomes a loaded state", async () => {
  stubFetch(200, { identity: IDENTITY, verifications: [RECORD], tokens: [TOKEN] });
  const state = await loadIdentity();
  assert.equal(state.kind, "loaded");
  if (state.kind === "loaded") {
    assert.equal(state.verifications.length, 1);
    assert.equal(state.tokens.length, 1);
    assert.equal(state.identity?.osa.claims["16plus_estimated"], true);
  }
});

test("missing verifications normalises to [] (this crashed VerificationRecordsSection)", async () => {
  stubFetch(200, { identity: IDENTITY, tokens: [TOKEN] });
  const state = await loadIdentity();
  assert.equal(state.kind, "loaded");
  if (state.kind === "loaded") {
    assert.deepEqual(state.verifications, []);
  }
});

test("wrong-typed fields normalise: tokens non-array => [], identity non-object => null, bad records dropped", async () => {
  stubFetch(200, { identity: "x", verifications: "y", tokens: 5 });
  const state = await loadIdentity();
  assert.equal(state.kind, "loaded");
  if (state.kind === "loaded") {
    assert.equal(state.identity, null);
    assert.deepEqual(state.verifications, []);
    assert.deepEqual(state.tokens, []);
  }
});

test("an identity without a usable osa block is null; a half-built osa is rebuilt strictly", async () => {
  stubFetch(200, { identity: { source: "community", osa: {} }, verifications: [], tokens: [] });
  const state = await loadIdentity();
  assert.equal(state.kind, "loaded");
  if (state.kind === "loaded") {
    assert.equal(state.identity, null);
  }
  stubFetch(200, { identity: { ...IDENTITY, osa: { claims: CLAIMS } }, verifications: [], tokens: [] });
  const second = await loadIdentity();
  if (second.kind === "loaded") {
    assert.equal(second.identity?.osa.last_attempt, null);
  }
});

test("bad token entries are dropped, good ones kept", async () => {
  stubFetch(200, { identity: null, verifications: [], tokens: [TOKEN, null, { name: "evil" }, { ...TOKEN, name: "vault", status: "weird" }] });
  const state = await loadIdentity();
  assert.equal(state.kind, "loaded");
  if (state.kind === "loaded") {
    assert.deepEqual(state.tokens.map((t) => t.name), ["community"]);
  }
});

test("an unusable body (not an object, or the old audiences shape) is an error, never a half-built loaded state", async () => {
  for (const body of [null, "x", 5, [], { audiences: [] }, {}]) {
    stubFetch(200, body);
    const state = await loadIdentity();
    assert.equal(state.kind, "error", JSON.stringify(body));
    mock.restoreAll();
  }
});

test("401 is signed out, other failures and thrown fetches are errors", async () => {
  stubFetch(401, null);
  assert.equal((await loadIdentity()).kind, "signed_out");
  mock.restoreAll();
  stubFetch(500, { error: "unavailable" });
  assert.equal((await loadIdentity()).kind, "error");
  mock.restoreAll();
  mock.method(globalThis, "fetch", async () => {
    throw new Error("network");
  });
  assert.equal((await loadIdentity()).kind, "error");
});

test("decoded tokens: a non-array tokens field is an error (null), entries are guarded", async () => {
  stubFetch(200, { tokens: "x" });
  assert.equal(await loadDecodedTokens(), null);
  mock.restoreAll();
  stubFetch(200, { tokens: [{ name: "community", audience: "a", status: "present", payload: { sub: "x" } }, { name: "community" }, 7] });
  const out = await loadDecodedTokens();
  assert.equal(out?.length, 1);
  assert.deepEqual(out?.[0].payload, { sub: "x" });
});

// ---- Evidence: the REAL handler + REAL session reader, JSON round-tripped, fed to the client parser ----

const NS = "https://claims.kitsunekollective.demo/osa/";
const GOOD_SIX = {
  level: "16plus_verified",
  method: "connectid",
  provider: "persona",
  verification_types: ["verification/connect-id"],
  verified_at: "2026-10-01T00:00:00Z",
  inquiry_id: "inq_ABC123",
};

async function realRoundTrip(user: Record<string, unknown> | null): Promise<{ status: number; body: unknown }> {
  mock.module("@/lib/auth0", {
    namedExports: {
      auth0: {
        getSession: async () => {
          if (user === null) {
            return null;
          }
          return { user, tokenSet: { accessToken: "x", expiresAt: 1 }, internal: {} };
        },
      },
    },
  });
  const { GET } = await import("@/app/api/identity/route");
  const res = await GET();
  const text = await res.text();
  return { status: res.status, body: text === "" ? null : JSON.parse(text) };
}

const OWNER_USER = {
  nickname: "n",
  name: "Name",
  picture: "https://example.invalid/p.png",
  email: "a@b.c",
  email_verified: true,
  sub: "auth0|owner",
  [`${NS}record`]: [
    { level: "16plus_verified", method: "connectid", provider: "persona", verification_types: ["verification/digital-id-connect-id"], verified_at: "2026-10-21T21:48:49.919Z", inquiry_id: "inq_PLACEHOLDER1" },
    { level: "18plus_verified", method: "connectid", provider: "persona", verification_types: ["verification/digital-id-connect-id"], verified_at: "2026-10-22T03:07:31.785Z", inquiry_id: "inq_PLACEHOLDER2" },
  ],
};

test("evidence: a session shaped exactly like the owner's yields a two-item verifications list that survives the client parse", async () => {
  const { status, body } = await realRoundTrip(OWNER_USER);
  assert.equal(status, 200);
  assert.equal((body as { verifications: unknown[] }).verifications.length, 2);
  assert.equal(JSON.stringify(body).includes("auth0|owner"), false);
  mock.method(globalThis, "fetch", async () => new Response(JSON.stringify(body), { status: 200 }));
  const state = await loadIdentity();
  assert.equal(state.kind, "loaded");
  if (state.kind === "loaded") {
    assert.equal(state.verifications.length, 2);
    assert.equal(state.verifications[0].level, "16plus_verified");
    assert.equal(state.verifications[1].inquiry_id, "inq_PLACEHOLDER2");
  }
  mock.restoreAll();
});

const SESSION_CASES: [string, Record<string, unknown>][] = [
  ["session.user without the osa/record claim at all", { sub: "auth0|x" }],
  ["osa/record present", { sub: "auth0|x", [`${NS}record`]: [GOOD_SIX] }],
  ["osa/record present but every item fails the guards", { sub: "auth0|x", [`${NS}record`]: [{ level: "bad" }, "junk"] }],
  ["an old four-key record", { sub: "auth0|x", [`${NS}record`]: [{ level: "16plus_verified", method: "connectid", provider: "persona", verified_at: "2026-10-01T00:00:00Z" }] }],
  ["osa/record explicitly undefined", { sub: "auth0|x", [`${NS}record`]: undefined }],
  ["osa/record null", { sub: "auth0|x", [`${NS}record`]: null }],
  ["osa/record not an array", { sub: "auth0|x", [`${NS}record`]: "oops" }],
];

for (const [label, user] of SESSION_CASES) {
  test(`evidence: real handler always sends a verifications array, and the client keeps a loaded state: ${label}`, async () => {
    const { status, body } = await realRoundTrip(user);
    assert.equal(status, 200);
    const parsed = body as { verifications?: unknown; tokens?: unknown; identity?: unknown };
    assert.equal(Array.isArray(parsed.verifications), true, "verifications is an array in the JSON body");
    assert.equal(Array.isArray(parsed.tokens), true);
    assert.equal(parsed.identity, null);
    mock.method(globalThis, "fetch", async () => new Response(JSON.stringify(body), { status: 200 }));
    const state = await loadIdentity();
    assert.equal(state.kind, "loaded");
    if (state.kind === "loaded") {
      assert.equal(Array.isArray(state.verifications), true);
    }
    mock.restoreAll();
  });
}

test("evidence: a body from the OLD server shape (identity + tokens, no verifications) is the only way to get the crash input", async () => {
  mock.method(globalThis, "fetch", async () => new Response(JSON.stringify({ identity: null, tokens: [] }), { status: 200 }));
  const state = await loadIdentity();
  assert.equal(state.kind, "loaded");
  if (state.kind === "loaded") {
    assert.deepEqual(state.verifications, []);
  }
});

test("debug trail: client logs response key names and array-ness only, never values", async () => {
  const log = mock.method(console, "log", () => {});
  mock.method(globalThis, "fetch", async () => new Response(JSON.stringify({ identity: null, verifications: [GOOD_SIX], tokens: [] }), { status: 200 }));
  await loadIdentity();
  const lines = log.mock.calls.map((c) => String(c.arguments[0]));
  mock.restoreAll();
  assert.ok(lines.includes("[debug] inspector: response keys=identity,verifications,tokens verificationsIsArray=true tokensIsArray=true"));
  assert.equal(lines.join("\n").includes("inq_ABC123"), false);
});
