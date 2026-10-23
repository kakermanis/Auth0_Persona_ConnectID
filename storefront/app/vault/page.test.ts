/**
 * Page tests for /vault (18plus), mirroring app/community/page.test.ts.
 * The guard is mocked at lib/auth/session. Copy is placeholder (flagged).
 */
import { test, mock, before } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

let mockResult: unknown = { status: "unauthenticated" };
let guardCalls: string[] = [];

before(() => {
  mock.module("next/image.js", {
    defaultExport: (props: { src: string; alt: string }) => createElement("img", { src: props.src, alt: props.alt }),
  });
  mock.module("@/lib/useCart", { namedExports: { useCart: () => ({ addToCart: async () => {} }) } });
  mock.module("@/lib/auth/verificationContext", {
    namedExports: { buildVerificationContext: async () => ({ tier2: "18plus_estimated" }) },
  });
  mock.module("@/lib/auth/session", {
    namedExports: {
      resolveVerification: async (t: string) => {
        guardCalls.push(t);
        return mockResult;
      },
    },
  });
  process.env.VAULT_MIN_LEVEL = "18plus_estimated";
});

async function render(result: unknown): Promise<string> {
  mockResult = result;
  guardCalls = [];
  const mod = await import("./page.tsx");
  const element = await mod.default();
  return renderToStaticMarkup(element).replace(/&#x27;/g, "'");
}

const LOGIN_PREFIX = "/auth/login?";

function hrefs(html: string): string[] {
  return [...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1].replace(/&amp;/g, "&"));
}

test("guard is invoked for the 18plus threshold", async () => {
  await render({ status: "verified" });
  assert.deepEqual(guardCalls, ["18plus"]);
});

test("verified: the Vault catalogue renders (no placeholder), no login link, no Persona text", async () => {
  const html = await render({ status: "verified" });
  assert.match(html, /Collector's Vault/);
  assert.equal((html.match(/>R18\+</g) ?? []).length, 8);
  assert.equal(hrefs(html).some((h) => h.startsWith(LOGIN_PREFIX)), false);
  assert.doesNotMatch(html, /Persona|future update/);
});

for (const [name, result] of [
  ["unauthenticated", { status: "unauthenticated" }],
  ["unverified, no attempt", { status: "unverified", lastAttempt: null }],
] as const) {
  test(`interstitial for ${name}: 18 not 16, no Part 4A, Persona disclosure, decline`, async () => {
    const html = await render(result);
    assert.match(html, /18 or older/);
    assert.doesNotMatch(html, /\b16\b|Part 4A|Community Lounge/);
    assert.match(html, /Persona/);
    assert.match(html, /destroy/i);
    // The decline path is the equal-weight "Go back to the storefront" action beside "Agree and proceed".
    assert.match(html, /Go back to the storefront/);
    assert.deepEqual(
      [...html.matchAll(/<li data-method="([a-z_]+)"/g)].map((m) => m[1]),
      ["selfie", "connectid", "government_id"],
    );
  });
}

test("proceed link: SDK /auth/login with vault audience, scope superset, returnTo=/vault", async () => {
  const html = await render({ status: "unauthenticated" });
  const logins = hrefs(html).filter((h) => h.startsWith(LOGIN_PREFIX));
  assert.equal(logins.length, 1);
  const p = new URL(logins[0], "http://x").searchParams;
  assert.equal(p.get("returnTo"), "/vault");
  assert.equal(p.get("audience"), "https://api.kitsunekollective.demo/vault");
  assert.equal(
    p.get("scope"),
    "openid profile email offline_access access:collectors_vault status:collectors_vault",
  );
  assert.equal(p.has("prompt"), false);
  assert.equal(p.has("acr_values"), false);
  assert.ok(hrefs(html).includes("/"), "go back leads to the storefront");
});

test("retry: neutral message plus the full interstitial; outcome never rendered", async () => {
  const html = await render({ status: "unverified", lastAttempt: "inconclusive" });
  assert.match(html, /we couldn.t complete the check/i);
  assert.match(html, /18 or older/);
  assert.equal(hrefs(html).filter((h) => h.startsWith(LOGIN_PREFIX)).length, 1);
  assert.doesNotMatch(html, /not_of_age|inconclusive|too young|under ?age/i);
});

test("config_error (VAULT_MIN_LEVEL missing): unavailable page, no login path", async () => {
  const html = await render({ status: "config_error" });
  assert.match(html, /Collector's Vault unavailable/);
  assert.equal(hrefs(html).some((h) => h.startsWith(LOGIN_PREFIX)), false);
  assert.doesNotMatch(html, /Persona/);
});

const VAULT_INTRO =
  "The Collector's Vault sells products that are rated, or likely to be rated, R18+ under the Australian Classification scheme, for example for strong violence, horror or mature themes. This is Class 2 material under Part 9 of the Online Safety Act 2021, and access is restricted to adults.";

test("interstitial intro is the confirmed Vault wording, exactly, with no 16 / Part 4A / punitive wording", async () => {
  const html = await render({ status: "unauthenticated" });
  assert.ok(html.includes(VAULT_INTRO));
  assert.match(html, /Part 9/);
  assert.doesNotMatch(html, /\b16\b|Part 4A|Community Lounge|too young|not allowed|ineligible|banned/i);
  assert.match(html, /Age check needed for the Collector's Vault/);
});

test("verified vault content never calls a selfie result verified or claims a level or method", async () => {
  const html = await render({ status: "verified" });
  assert.doesNotMatch(html, /verified|estimate|selfie|Persona/i);
});
