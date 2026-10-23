/**
 * Page tests for /community (Slice 2a-ii), against
 * docs/slice2a-design-note.md Decision 2 (pages (i)/(iii), verified view),
 * criteria B and G, and docs/slice2a-ii-test-plan.md Seam 5. Static
 * assertions on rendered markup; the guard is mocked at lib/auth/session.
 * Page (ii) is intentionally not built and not tested.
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

test("guard is invoked for the 16plus threshold", async () => {
  await render({ status: "verified" });
  assert.deepEqual(guardCalls, ["16plus"]);
});

test("(a) verified: the feed renders (stage 2b), with no interstitial or login link", async () => {
  const html = await render({ status: "verified" });
  assert.match(html, /Community Lounge/);
  assert.match(html, /data-post="p1"/);
  assert.equal(hrefs(html).some((h) => h.startsWith(LOGIN_PREFIX)), false);
  assert.doesNotMatch(html, /Persona/);
});

for (const [name, result] of [
  ["unauthenticated", { status: "unauthenticated" }],
  ["unverified, no attempt", { status: "unverified", lastAttempt: null }],
] as const) {
  test(`(b) page (i) for ${name}: Part 4A reason, Persona third party, retention, decline`, async () => {
    const html = await render(result);
    assert.match(html, /Online Safety Act/);
    assert.match(html, /Part 4A/);
    assert.match(html, /Persona/);
    assert.match(html, /third part/i);
    assert.match(html, /biometric/i);
    assert.match(html, /destroy/i);
    assert.match(html, /inquiry (ID|id)/);
    assert.match(html, /method (you used|used)/i);
    assert.match(html, /not used to decide/i);
    assert.match(html, /decline/i);
    assert.match(html, /keep browsing/i);
  });
}

test("page (i): three methods as equal choices, each with its own collection statement", async () => {
  const html = await render({ status: "unauthenticated" });
  const items = [...html.matchAll(/<li data-method="([a-z_]+)"[^>]*>([\s\S]*?)<\/li>/g)];
  assert.deepEqual(items.map((m) => m[1]), ["selfie", "connectid", "government_id"]);
  for (const m of items) {
    assert.match(m[2], /collect/i, `${m[1]} states what is collected`);
  }
  // Equal weight: identical element structure, no pre-selection.
  assert.doesNotMatch(html, /<[^>]+\s(checked|selected|autofocus|autoFocus)(=|\s|>|\/)/);
  assert.doesNotMatch(html, /<input/);
  assert.doesNotMatch(html, /all methods (are )?accepted/i);
});

test("criterion G: government-ID notice sits inside the government-ID option and names the alternatives", async () => {
  const html = await render({ status: "unauthenticated" });
  const gov = html.match(/<li data-method="government_id"[^>]*>([\s\S]*?)<\/li>/);
  assert.ok(gov, "government ID option present");
  const notice = gov[1].match(/<p data-notice="government-id-not-accepted"[^>]*>([\s\S]*?)<\/p>/);
  assert.ok(notice, "notice is inside the government-ID option");
  assert.match(notice[1], /not yet accepted in this demo/i);
  assert.match(notice[1], /may not complete/i);
  assert.match(notice[1], /selfie or ConnectID/i);
  // Not present on the other methods.
  const others = html.replace(gov[0], "");
  assert.doesNotMatch(others, /government-id-not-accepted/);
});

test("page (i): proceed link goes to SDK /auth/login with gated scope, audience, returnTo; no prompt/acr_values", async () => {
  const html = await render({ status: "unauthenticated" });
  const logins = hrefs(html).filter((h) => h.startsWith(LOGIN_PREFIX));
  assert.equal(logins.length, 1);
  const p = new URL(logins[0], "http://x").searchParams;
  assert.equal(p.get("returnTo"), "/community");
  assert.equal(p.get("audience"), "https://api.kitsunekollective.demo/community-lounge");
  assert.equal(
    p.get("scope"),
    "openid profile email offline_access read:community_lounge write:community_lounge status:community_lounge",
  );
  assert.equal(p.has("prompt"), false);
  assert.equal(p.has("acr_values"), false);
});

test("page (i): no auto-redirect; equal-weight go-back to the storefront, same element type and class", async () => {
  const html = await render({ status: "unauthenticated" });
  assert.doesNotMatch(html, /http-equiv|<script|location\.|window\./i);
  const anchors = [...html.matchAll(/<a ([^>]*)>([^<]*)<\/a>/g)];
  const proceed = anchors.find((a) => a[1].includes("/auth/login"));
  const back = anchors.find((a) => /storefront/i.test(a[2]));
  assert.ok(proceed && back, "both actions are anchors");
  const cls = (attrs: string) => attrs.match(/class="([^"]*)"/)?.[1];
  assert.equal(cls(proceed[1]), cls(back[1]));
  assert.ok(cls(proceed[1]));
  assert.match(proceed[2], /agree/i);
  assert.ok(hrefs(html).includes("/"), "go back leads to the storefront");
});

test("page (i) copy never states or implies age, outcome or reason beyond could-not-complete", async () => {
  const html = await render({ status: "unauthenticated" });
  assert.doesNotMatch(html, /too young|under ?age|not_of_age|inconclusive/i);
});

for (const outcome of ["inconclusive", "not_of_age"] as const) {
  test(`(c) page (iii) for last_attempt=${outcome}: neutral message plus the full page (i) interstitial; outcome never rendered`, async () => {
    const html = await render({ status: "unverified", lastAttempt: outcome });
    assert.match(html, /we couldn.t complete the check/i);
    assert.match(html, /you can try again/i);
    assert.match(html, /Part 4A/);
    assert.match(html, /data-notice="government-id-not-accepted"/);
    assert.equal(hrefs(html).filter((h) => h.startsWith(LOGIN_PREFIX)).length, 1);
    assert.doesNotMatch(html, /not_of_age|inconclusive|too young|under ?age|could not confirm you meet/i);
    assert.doesNotMatch(html, /http-equiv|<script/i);
  });
}

test("page (i) alone does not show the retry message", async () => {
  const html = await render({ status: "unauthenticated" });
  assert.doesNotMatch(html, /we couldn.t complete the check/i);
});

test("config_error: unavailable page with no login/Persona path", async () => {
  const html = await render({ status: "config_error" });
  assert.equal(hrefs(html).some((h) => h.startsWith(LOGIN_PREFIX)), false);
  assert.doesNotMatch(html, /Persona/);
});

test("W1/W2: exact retention sentence and selfie estimate wording; 'verified' never describes the selfie result", async () => {
  const html = await render({ status: "unauthenticated" });
  assert.ok(
    html.includes(
      "This site keeps only the result of the check (for a selfie this is an age estimate, not a verified age), the method you used, the inquiry ID and the date.",
    ),
  );
  assert.ok(html.includes("uses it to estimate whether you are 16 or older. This is an estimate, not proof of your age."));
  assert.doesNotMatch(html, /verified flag/i);
  // The only permitted use of "verified" is the negation inside the retention sentence.
  const stripped = html.replace("not a verified age", "");
  assert.doesNotMatch(stripped, /\bverified\b/i);
  const retry = await render({ status: "unverified", lastAttempt: "inconclusive" });
  assert.ok(retry.includes("This is an estimate, not proof of your age."));
  assert.ok(retry.includes("not a verified age), the method you used"));
});
