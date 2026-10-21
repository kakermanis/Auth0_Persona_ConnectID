/**
 * Tests for the Identity Inspector content (static markup; the repo has no
 * DOM test framework, so open/focus fetch behaviour is asserted from the
 * component source) and for display-data isolation from gates.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { IdentityPanelContent, type InspectorState } from "./IdentityPanelContent.tsx";
import type { AudienceView } from "@/lib/auth/identityProjection";

const root = path.resolve(import.meta.dirname, "..");
const read = (rel: string) => readFileSync(path.join(root, rel), "utf8");

function render(state: InspectorState): string {
  return renderToStaticMarkup(createElement(IdentityPanelContent, { state, onRetry: () => {} })).replace(/&#x27;/g, "'");
}

const OSA = {
  claims: { "16plus_estimated": true, "16plus_verified": false, "18plus_estimated": false, "18plus_verified": true },
  acr: "urn:test:acr",
  amr: [],
  ivm: ["connectid"],
  verification: [{ level: "16plus_estimated" as const, method: "selfie", provider: "persona", verified_at: "2026-10-01" }],
  last_attempt: { threshold: "16plus" as const, outcome: "not_of_age" as const },
};
const IDENTITY = { source: "community" as const, expired: false, iat: 1, exp: 2, expires_in_s: 60, osa: OSA };
const TOKENS: AudienceView[] = [
  {
    name: "community",
    audience: "https://api.kitsunekollective.demo/community-lounge",
    status: "present",
    scope: ["read:community_lounge"],
    iat: 1,
    exp: 2,
    expires_in_s: 60,
    osa: OSA,
  },
  { name: "vault", audience: "https://api.kitsunekollective.demo/vault", status: "not_loaded" },
];
const LOADED: InspectorState = { kind: "loaded", identity: IDENTITY, tokens: TOKENS };

test("signed out, loading and error states", () => {
  assert.match(render({ kind: "signed_out" }), /Sign in to see your identity/);
  assert.doesNotMatch(render({ kind: "signed_out" }), /data-claim/);
  assert.match(render({ kind: "loading" }), /Loading/);
  const error = render({ kind: "error" });
  assert.match(error, /Could not load/);
  assert.match(error, /Retry/);
});

test("identity null: 'Nothing loaded yet', no claim rows, never unverified / Not held", () => {
  const html = render({ kind: "loaded", identity: null, tokens: TOKENS });
  assert.ok(html.includes("Nothing loaded yet. Details appear here after you visit an area that uses them."));
  assert.doesNotMatch(html, /data-claim|Not held|unverified|verify now|get verified/i);
});

test("merged view: four claim rows with icon plus Held / Not held text, no per-audience sections, no badge", () => {
  const html = render(LOADED);
  const rows = [...html.matchAll(/data-claim="([a-z0-9_]+)"/g)].map((m) => m[1]);
  assert.deepEqual(rows, ["16plus_estimated", "16plus_verified", "18plus_estimated", "18plus_verified"]);
  assert.equal((html.match(/>Held</g) ?? []).length, 2);
  assert.equal((html.match(/>Not held</g) ?? []).length, 2);
  assert.equal((html.match(/<svg/g) ?? []).length >= 4, true);
  assert.doesNotMatch(html, /data-audience=|highest|tier|badge|failed|denied|blocked|ineligible|unverified/i);
  assert.match(html, /Cached, as of last refresh/);
  // The freshness line sits directly above the four rows.
  assert.match(html, /Cached, as of last refresh<\/p><ul data-list="claims"/);
  assert.doesNotMatch(html, /eligib|highest|current\b/i);
});

test("raw last_attempt enum strings appear nowhere in the rendered output, including details sections", () => {
  const tokenWithAttempt: AudienceView = { ...TOKENS[0], osa: { ...OSA, last_attempt: { threshold: "16plus", outcome: "inconclusive" } } };
  for (const html of [render(LOADED), render({ kind: "loaded", identity: IDENTITY, tokens: [tokenWithAttempt, TOKENS[1]] })]) {
    assert.doesNotMatch(html, /not_of_age|inconclusive/);
  }
});

test("Technical details and Token details are collapsed by default; Token details lists both tokens", () => {
  const html = render(LOADED);
  assert.match(html, /<details data-section="technical"(?![^>]*\sopen)/);
  assert.match(html, /<details data-section="tokens"(?![^>]*\sopen)/);
  assert.match(html, /Technical details/);
  assert.match(html, /Token details/);
  const tokens = html.match(/<details data-section="tokens"[\s\S]*?<\/details>/);
  assert.ok(tokens);
  assert.match(tokens[0], /community/);
  assert.match(tokens[0], /vault/);
  assert.match(tokens[0], /not loaded/i);
  assert.match(html, /urn:test:acr/);
  assert.match(html, /connectid/);
});

test("last attempt: mapped wording only, raw enum never rendered, neutral note; unknown falls back", () => {
  const html = render(LOADED);
  assert.match(html, /Last age check attempt \(for the community area\)/);
  assert.match(html, /Age check not confirmed/);
  assert.match(html, /Check attempted: 16\+/);
  assert.match(html, /Used only to route you back to the right page\. It does not decide access\./);
  assert.doesNotMatch(html, /not_of_age|inconclusive|text-red|bg-red/i);
  const odd = { ...IDENTITY, osa: { ...OSA, last_attempt: { threshold: "16plus" as const, outcome: "WEIRD" as unknown as "inconclusive" } } };
  const unknown = render({ kind: "loaded", identity: odd, tokens: TOKENS });
  assert.match(unknown, /Age check could not be completed/);
  assert.doesNotMatch(unknown, /WEIRD/);
  const none = render({ kind: "loaded", identity: { ...IDENTITY, osa: { ...OSA, last_attempt: null } }, tokens: TOKENS });
  assert.doesNotMatch(none, /Last age check attempt/);
});

test("expired identity shows 'expired' freshness, not an entitlement statement", () => {
  const html = render({ kind: "loaded", identity: { ...IDENTITY, expired: true, expires_in_s: 0 }, tokens: TOKENS });
  assert.match(html, /expired/i);
  assert.doesNotMatch(html, /unverified|ineligible/i);
});

test("exact captions and retention line visible with the records (outside any details)", () => {
  const html = render(LOADED);
  assert.ok(html.includes("This panel is informational. Each page decides access from its own token. It shows only your own details and is not shared."));
  const retention =
    "Shown from your own session. We keep only the result, the method you chose, the provider and the date; the provider destroys the documents or images you submitted (s 63F(3)(a)).";
  assert.ok(html.includes(retention));
  const outsideDetails = html.replace(/<details[\s\S]*?<\/details>/g, "");
  assert.ok(outsideDetails.includes(retention));
  assert.match(html, /method you chose: selfie/);
});

test("no links, buttons or calls to action into an inquiry in loaded content", () => {
  const html = render(LOADED);
  assert.doesNotMatch(html, /<a |<button|href=|\/auth\/login|verify|try again|re-?attempt/i);
});

test("fetches /api/identity only while open, and again on window focus", () => {
  const src = read("components/IdentityInspector.tsx");
  assert.match(src, /fetch\("\/api\/identity"/);
  assert.match(src, /if \(!isOpen\) \{\s*return;\s*\}/);
  assert.match(src, /addEventListener\("focus"/);
  assert.match(src, /removeEventListener\("focus"/);
});

test("nothing hardcoded remains in the component", () => {
  const src = read("components/IdentityInspector.tsx") + read("components/IdentityPanelContent.tsx");
  assert.doesNotMatch(src, /EXAMPLE_STATES|Concept Preview|Illustrative|type="radio"|user-12345|auth0\|/);
});

test("display data never feeds a gate: no gate module imports the projection or labels", () => {
  const gates = [
    "lib/auth/session.ts",
    "lib/auth/gatedPage.ts",
    "lib/auth/gatedRefresh.ts",
    "lib/auth/osaClaims.ts",
    "proxy.ts",
    "app/community/page.tsx",
    "app/vault/page.tsx",
    "components/GatedAreaPage.tsx",
  ];
  for (const file of gates) {
    assert.doesNotMatch(read(file), /identityProjection|identityLabels/, file);
  }
});
