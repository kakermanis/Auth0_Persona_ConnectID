/**
 * Page tests for /vault (18plus), mirroring app/community/page.test.ts.
 * The guard is mocked at lib/auth/session. Copy is placeholder (flagged).
 */
import { test, mock, before } from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";

let mockResult: unknown = { status: "unauthenticated" };
let guardCalls: string[] = [];

before(() => {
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

test("verified: neutral placeholder, no login link, no 18+ verified claim", async () => {
  const html = await render({ status: "verified" });
  assert.match(html, /Collector's Vault/);
  assert.match(html, /you now have access/i);
  assert.match(html, /future update/i);
  assert.ok(hrefs(html).includes("/catalog"));
  assert.equal(hrefs(html).some((h) => h.startsWith(LOGIN_PREFIX)), false);
  assert.doesNotMatch(html, /18\+ verified|Persona/);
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
    assert.match(html, /decline/i);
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
  "The Collector's Vault contains material that Australian online safety law treats as restricted to adults (material that is, or is likely to be, rated R18+ or similar). Under Part 9 of the Online Safety Act 2021, access to this kind of material must be behind an age check, so that people under 18 cannot get in. That is why we ask. To enter, we need to check that you are 18 or older. You do not have to: you can decline and keep browsing the rest of the store.";

test("interstitial intro is the compliance-drafted Part 9 wording, exactly, with no 16 / Part 4A / punitive wording", async () => {
  const html = await render({ status: "unauthenticated" });
  assert.ok(html.includes(VAULT_INTRO));
  assert.match(html, /Part 9/);
  assert.doesNotMatch(html, /\b16\b|Part 4A|Community Lounge|too young|not allowed|ineligible|banned/i);
  assert.match(html, /Age check needed for the Collector's Vault/);
});

test("verified vault content makes no level, method or age claim", async () => {
  const html = await render({ status: "verified" });
  assert.ok(html.includes("You now have access to the Vault. Vault content is coming in a future update."));
  assert.doesNotMatch(html, /verified|estimate|selfie|\b18\b/i);
});
