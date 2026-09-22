/**
 * Unit tests for session.ts#resolveCommunityVerification (Slice 2a-ii
 * route guard), against docs/slice2a-design-note.md ("Implications for
 * Slice 2a-ii Implementation") and docs/solutionArchitecture.md
 * Principle 4/Principle 8.
 *
 * Mocks the Auth0 SDK client (lib/auth0.ts) via node:test's
 * mock.module, per this project's established seam-mocking convention
 * (see app/api/catalog/route.test.ts) — this is a unit test of the guard
 * LOGIC against constructed fake claim payloads, deliberately not a live
 * Auth0 round-trip (the real tenant/Post-Login Action isn't configured
 * yet, per this task's instructions).
 *
 * Run with:
 *   node --experimental-test-module-mocks \
 *        --import=../../test-support/register-alias-loader.mjs \
 *        --test lib/auth/session.test.ts
 */
import { test, mock, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { OSA_CLAIMS_CLAIM, ACR_16PLUS_ESTIMATED, OSA_ACR_CLAIM } from "./osaClaims.ts";

let mockSession: { user: { sub: string } } | null = null;
let mockGetAccessToken: () => Promise<{ token: string }> = async () => {
  throw new Error("mockGetAccessToken not configured for this test");
};

before(() => {
  mock.module("@/lib/auth0", {
    namedExports: {
      auth0: {
        getSession: async () => mockSession,
        getAccessToken: async () => mockGetAccessToken(),
      },
    },
  });
});

beforeEach(() => {
  mockSession = null;
  mockGetAccessToken = async () => {
    throw new Error("mockGetAccessToken not configured for this test");
  };
});

/**
 * Builds a fake (unsigned, 3-segment) JWT string carrying the given
 * payload, so decodeJwtPayloadUnverified's base64url-decode path is
 * exercised the same way it would be against a real Auth0-issued token —
 * only the payload segment is inspected, per this module's doc comment on
 * why signature verification is intentionally skipped here.
 */
function fakeJwt(payload: object): string {
  const header = Buffer.from(JSON.stringify({ alg: "none" })).toString("base64url");
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${header}.${body}.`;
}

test("resolveCommunityVerification: no session -> unauthenticated", async () => {
  mockSession = null;
  const { resolveCommunityVerification } = await import("./session.ts");
  assert.equal(await resolveCommunityVerification(), "unauthenticated");
});

test("resolveCommunityVerification: session exists, access token carries 16plus_estimated -> verified", async () => {
  mockSession = { user: { sub: "auth0|user-1" } };
  mockGetAccessToken = async () => ({
    token: fakeJwt({
      sub: "auth0|user-1",
      [OSA_ACR_CLAIM]: ACR_16PLUS_ESTIMATED,
      [OSA_CLAIMS_CLAIM]: { "16plus_estimated": true, "16plus_verified": false, "18plus_verified": false },
    }),
  });
  const { resolveCommunityVerification } = await import("./session.ts");
  assert.equal(await resolveCommunityVerification(), "verified");
});

test("resolveCommunityVerification: session exists, access token has osa/claims all false -> insufficient", async () => {
  mockSession = { user: { sub: "auth0|user-2" } };
  mockGetAccessToken = async () => ({
    token: fakeJwt({
      sub: "auth0|user-2",
      [OSA_CLAIMS_CLAIM]: { "16plus_estimated": false, "16plus_verified": false, "18plus_verified": false },
    }),
  });
  const { resolveCommunityVerification } = await import("./session.ts");
  assert.equal(await resolveCommunityVerification(), "insufficient");
});

test("resolveCommunityVerification: session exists, access token missing osa/claims entirely -> insufficient", async () => {
  mockSession = { user: { sub: "auth0|user-3" } };
  mockGetAccessToken = async () => ({
    token: fakeJwt({ sub: "auth0|user-3" }),
  });
  const { resolveCommunityVerification } = await import("./session.ts");
  assert.equal(await resolveCommunityVerification(), "insufficient");
});

test("resolveCommunityVerification: getAccessToken throws (e.g. audience not yet registered in real tenant) -> insufficient, not an unhandled error", async () => {
  mockSession = { user: { sub: "auth0|user-4" } };
  mockGetAccessToken = async () => {
    throw new Error("simulated: audience not configured");
  };
  const { resolveCommunityVerification } = await import("./session.ts");
  assert.equal(await resolveCommunityVerification(), "insufficient");
});

test("resolveCommunityVerification: getAccessToken returns a non-JWT (opaque) token -> insufficient, not a thrown error", async () => {
  mockSession = { user: { sub: "auth0|user-5" } };
  mockGetAccessToken = async () => ({ token: "opaque-token-not-a-jwt" });
  const { resolveCommunityVerification } = await import("./session.ts");
  assert.equal(await resolveCommunityVerification(), "insufficient");
});

test("resolveCommunityVerification: session exists, higher tier (18plus_verified) still satisfies 16+ gate -> verified", async () => {
  mockSession = { user: { sub: "auth0|user-6" } };
  mockGetAccessToken = async () => ({
    token: fakeJwt({
      sub: "auth0|user-6",
      [OSA_CLAIMS_CLAIM]: { "16plus_estimated": false, "16plus_verified": false, "18plus_verified": true },
    }),
  });
  const { resolveCommunityVerification } = await import("./session.ts");
  assert.equal(await resolveCommunityVerification(), "verified");
});
