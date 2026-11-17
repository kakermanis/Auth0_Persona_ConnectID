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
import { DecodedTokensView } from "./DecodedTokensSection.tsx";
import { projectVerifications, type AudienceView } from "@/lib/auth/identityProjection";

const root = path.resolve(import.meta.dirname, "..");
const read = (rel: string) => readFileSync(path.join(root, rel), "utf8");

function render(state: InspectorState): string {
  return renderToStaticMarkup(createElement(IdentityPanelContent, { state, onRetry: () => {} })).replace(/&#x27;/g, "'");
}

const OSA = {
  claims: { "16plus_estimated": true, "16plus_verified": false, "18plus_estimated": false, "18plus_verified": true },
  last_attempt: { threshold: "16plus" as const, outcome: "not_of_age" as const },
};
const VERIFICATIONS = [
  {
    level: "16plus_verified" as const,
    method: "connectid",
    provider: "persona",
    verification_types: ["verification/connect-id"],
    verified_at: "2026-10-01T00:00:00Z",
    inquiry_id: "inq_AAA111",
  },
  {
    level: "18plus_estimated" as const,
    method: "selfie",
    provider: "persona",
    verification_types: ["verification/selfie", "verification/government-id"],
    verified_at: "2026-10-02T00:00:00Z",
  },
];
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
const LOADED: InspectorState = { kind: "loaded", verifications: VERIFICATIONS, identity: IDENTITY, tokens: TOKENS };

test("signed out shows Claims with all four levels Not held and none of the session-only sections", () => {
  const html = render({ kind: "signed_out" });
  assert.match(html, /data-section="claims"/);
  for (const level of ["16plus_estimated", "16plus_verified", "18plus_estimated", "18plus_verified"]) {
    assert.match(html, new RegExp(`data-claim="${level}"`));
  }
  assert.equal((html.match(/Not held/g) ?? []).length, 4);
  assert.doesNotMatch(html, />Held</);
  assert.doesNotMatch(html, /data-section="verification"|data-section="tokens"|Verification Records|Token details|Decoded Tokens/);
  assert.doesNotMatch(html, /Nothing loaded yet/);
});

test("signed out: the inspector makes no identity request and renders the signed-out state", () => {
  const src = read("components/IdentityInspector.tsx");
  assert.match(src, /isLoggedIn: boolean/);
  assert.match(src, /if \(!isOpen \|\| !isLoggedIn\)/);
  assert.match(read("components/SiteHeader.tsx"), /<IdentityInspector isLoggedIn=\{isLoggedIn\} \/>/);
});

test("loading and error states", () => {
  assert.match(render({ kind: "loading" }), /Loading/);
  const error = render({ kind: "error" });
  assert.match(error, /Could not load/);
  assert.match(error, /Retry/);
});

test("identity null: 'Nothing loaded yet', no claim rows, never unverified / Not held", () => {
  const html = render({ kind: "loaded", verifications: VERIFICATIONS, identity: null, tokens: TOKENS });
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

test("raw last_attempt enum strings never appear in the plain-language section or any data row (collapsed Decoded Tokens holds none)", () => {
  const tokenWithAttempt: AudienceView = { ...TOKENS[0], osa: { ...OSA, last_attempt: { threshold: "16plus", outcome: "inconclusive" } } };
  for (const html of [render(LOADED), render({ kind: "loaded", verifications: VERIFICATIONS, identity: IDENTITY, tokens: [tokenWithAttempt, TOKENS[1]] })]) {
    const withoutDecodedSection = html.replace(/<details data-section="decoded-tokens"[\s\S]*?<\/details>/, "");
    assert.doesNotMatch(withoutDecodedSection, /not_of_age|inconclusive/);
    assert.doesNotMatch(html, /not_of_age|inconclusive/);
  }
});

test("Technical details is gone; Token details is collapsed by default and lists both tokens", () => {
  const html = render(LOADED);
  assert.doesNotMatch(html, /Technical details|data-section="technical"|urn:test:acr|>acr<|>amr<|>ivm<|connectid<\/code>/);
  assert.match(html, /<details data-section="tokens"(?![^>]*\sopen)/);
  assert.match(html, /Token details/);
  const tokens = html.match(/<details data-section="tokens"[\s\S]*?<\/details>/);
  assert.ok(tokens);
  assert.match(tokens[0], /community/);
  assert.match(tokens[0], /vault/);
  assert.match(tokens[0], /not loaded/i);
});

test("Claims and Verification Records are open by default; Token details and Decoded Tokens are closed", () => {
  const html = render(LOADED);
  assert.match(html, /<details data-section="claims"[^>]*\sopen/);
  assert.match(html, /<details data-section="verification"[^>]*\sopen/);
  assert.match(html, /<details data-section="tokens"(?![^>]*\sopen)/);
  assert.match(html, /<details data-section="decoded-tokens"(?![^>]*\sopen)/);
});

test("Verification Records shows whenever there are records, even with no cached token; order and sections", () => {
  for (const identity of [IDENTITY, null]) {
    const html = render({ kind: "loaded", verifications: VERIFICATIONS, identity, tokens: TOKENS });
    assert.equal((html.match(/<li data-record/g) ?? []).length, 2);
    assert.match(html, /Verification Records/);
  }
  const html = render(LOADED);
  const order = ["data-section=\"claims\"", "data-section=\"verification\"", "data-section=\"tokens\"", "data-section=\"decoded-tokens\""].map((m) => html.indexOf(m));
  assert.deepEqual([...order].sort((x, y) => x - y), order);
  assert.doesNotMatch(html, /Verification Method|Verification records/);
});

test("Verification Records: exact line, exact labels, values exactly as stored, omitted lines when absent", () => {
  const html = render(LOADED);
  const section = html.match(/<details data-section="verification"[\s\S]*?<\/details>/);
  assert.ok(section);
  assert.equal(section[0].includes("Cached"), false);
  assert.equal(section[0].includes("values stored for your verification checks"), false);
  const records = [...section[0].matchAll(/<li data-record[\s\S]*?<\/li>/g)].map((m) => m[0]);
  const labelsOf = (record: string) => [...record.matchAll(/<dt[^>]*>([^<]*)<\/dt>/g)].map((m) => m[1]);
  assert.deepEqual(labelsOf(records[0]), ["Level:", "Method:", "Provider:", "Verification type:", "Date:", "Inquiry ID:"]);
  assert.deepEqual(labelsOf(records[1]), ["Level:", "Method:", "Provider:", "Verification type:", "Date:"]);
  assert.match(records[0], /<dd[^>]*>16plus_verified<\/dd>/);
  assert.match(records[0], /<dd[^>]*>connectid<\/dd>/);
  assert.match(records[0], /<dd[^>]*>persona<\/dd>/);
  assert.match(records[0], /<dd[^>]*>verification\/connect-id<\/dd>/);
  assert.match(records[0], /<dd[^>]*>2026-10-01T00:00:00Z<\/dd>/);
  assert.match(records[0], /<dd[^>]*>inq_AAA111<\/dd>/);
  assert.match(records[1], /<dd[^>]*>verification\/selfie, verification\/government-id<\/dd>/);
  assert.doesNotMatch(section[0], /Template ID|template/i);
});

test("an old four-key record still renders: no verification types or inquiry lines", () => {
  const old = projectVerifications([{ level: "16plus_verified", method: "connectid", provider: "persona", verified_at: "2026-10-01T00:00:00Z" }]);
  const html = render({ kind: "loaded", verifications: old, identity: null, tokens: TOKENS });
  assert.doesNotMatch(html, /Verification type:|Inquiry ID:/);
  assert.match(html, /Level:/);
});

test("records are ordered by verified_at, oldest first, whatever the input order", () => {
  const [first, second] = VERIFICATIONS;
  for (const verifications of [[first, second], [second, first]]) {
    const html = render({ kind: "loaded", verifications, identity: null, tokens: TOKENS });
    assert.ok(html.indexOf("16plus_verified") < html.indexOf("18plus_estimated"));
  }
});

test("no 'Verified' text next to an estimated record, no outcome content, no highlight in Verification Records", () => {
  const html = render(LOADED);
  const section = html.match(/<details data-section="verification"[\s\S]*?<\/details>/);
  assert.ok(section);
  const estimated = section[0].match(/<li data-record[\s\S]*?18plus_estimated[\s\S]*?<\/li>/);
  assert.ok(estimated);
  assert.doesNotMatch(estimated[0], /Verified\b/);
  assert.doesNotMatch(section[0], /attempt|outcome|not_of_age|inconclusive|<strong|<b>|<mark|font-bold|best|strongest|highest|Not verified|Unverified|Held|Not held/i);
});

test("no records: only 'No records', never unverified wording", () => {
  const html = render({ kind: "loaded", verifications: [], identity: null, tokens: TOKENS });
  assert.match(html, /No records/);
  assert.doesNotMatch(html, /Not verified|Unverified/i);
});

test("the derived Verification Method section and its lookup functions are gone", () => {
  const labels = read("lib/auth/identityLabels.ts");
  const panel = read("components/IdentityPanelContent.tsx");
  for (const gone of ["describeAssurance", "describeVerificationMethod", "VERIFICATION_METHOD", "ASSURANCE_LABEL", "derived from your stored records", "Verification Method"]) {
    assert.equal(labels.includes(gone) || panel.includes(gone), false, gone);
  }
  assert.equal(labels.includes("describeRecordLevel"), false);
});

test("last attempt: mapped wording only, raw enum never rendered, neutral note; unknown falls back", () => {
  const html = render(LOADED);
  assert.match(html, /Last age check attempt \(for the community area\)/);
  assert.match(html, /Age check not confirmed/);
  assert.match(html, /Check attempted: 16\+/);
  assert.match(html, /Used only to route you back to the right page\. It does not decide access\./);
  assert.doesNotMatch(html, /not_of_age|inconclusive|text-red|bg-red/i);
  const odd = { ...IDENTITY, osa: { ...OSA, last_attempt: { threshold: "16plus" as const, outcome: "WEIRD" as unknown as "inconclusive" } } };
  const unknown = render({ kind: "loaded", verifications: VERIFICATIONS, identity: odd, tokens: TOKENS });
  assert.match(unknown, /Age check could not be completed/);
  assert.doesNotMatch(unknown, /WEIRD/);
  const none = render({ kind: "loaded", verifications: VERIFICATIONS, identity: { ...IDENTITY, osa: { ...OSA, last_attempt: null } }, tokens: TOKENS });
  assert.doesNotMatch(none, /Last age check attempt/);
});

test("expired identity shows 'expired' freshness, not an entitlement statement", () => {
  const html = render({ kind: "loaded", verifications: VERIFICATIONS, identity: { ...IDENTITY, expired: true, expires_in_s: 0 }, tokens: TOKENS });
  assert.match(html, /expired/i);
  assert.doesNotMatch(html, /unverified|ineligible/i);
});

test("removed blurbs: no retention line, no bottom caption; freshness line and null text kept", () => {
  const html = render(LOADED);
  assert.doesNotMatch(html, /Shown from your own session|63F|This panel is informational|not your current status|Informational only/);
  assert.ok(html.includes("Cached, as of last refresh"));
});

test("claim icons: Held is green, Not held is a yellow ring, both with text so colour is not the only signal", () => {
  const html = render(LOADED);
  const held = html.match(/<li data-claim="16plus_estimated"[\s\S]*?<\/li>/);
  const notHeld = html.match(/<li data-claim="16plus_verified"[\s\S]*?<\/li>/);
  assert.ok(held && notHeld);
  assert.match(held[0], /var\(--status-held\)/);
  assert.match(held[0], />Held</);
  assert.match(notHeld[0], /var\(--status-not-held\)/);
  assert.match(notHeld[0], />Not held</);
  assert.match(notHeld[0], /<circle/);
  assert.doesNotMatch(notHeld[0], /<path|<line|polygon|triangle|!/);
  assert.doesNotMatch(html, /text-red|bg-red|#d81d1d/);
});

test("token details: aud block then one grouped scope list under a single 'scope' label; expired is worded", () => {
  const expiredToken: AudienceView = { ...TOKENS[0], status: "expired", expires_in_s: 0, scope: ["a:one", "b:two"] };
  const html = render({ kind: "loaded", verifications: VERIFICATIONS, identity: IDENTITY, tokens: [expiredToken, TOKENS[1]] });
  const community = html.match(/<li data-token="community"[\s\S]*?<\/li>/);
  assert.ok(community);
  assert.match(community[0], />aud</);
  assert.match(community[0], /api\.kitsunekollective\.demo\/community-lounge/);
  assert.equal((community[0].match(/>scope</g) ?? []).length, 1);
  assert.ok(community[0].indexOf(">aud<") < community[0].indexOf(">scope<"));
  assert.match(community[0], /a:one[\s\S]*b:two/);
  assert.match(community[0], /expired/);
});

test("no links, buttons or calls to action into an inquiry in loaded content", () => {
  // The demo-only Demo Reset section (its own buttons) is covered by its own tests below.
  const html = render(LOADED).replace(/<details data-section="demo-reset"[\s\S]*?<\/details>/, "");
  assert.doesNotMatch(html, /<a |<button|href=|\/auth\/login|verify|try again|re-?attempt/i);
});

test("fetches /api/identity only while open, and again on window focus", () => {
  const src = read("components/IdentityInspector.tsx");
  assert.match(read("lib/auth/identityClient.ts"), /fetch\("\/api\/identity"/);
  assert.match(src, /loadIdentity\(\)/);
  assert.match(src, /if \(!isOpen \|\| !isLoggedIn\) \{[\s\S]*?return;\s*\}/);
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

const NOTE_DECODED =
  "These are the decoded contents of your session tokens. Values inside them are used by this site to provide appropriate access.";
const NOTE_ATTEMPT =
  "A label such as 'not_of_age' only means an age check was not confirmed at the time. It says nothing about who you are or how old you are.";
const CAVEAT =
  "Decoded for display only. The signature is not checked here, so treat these values as what the token says, not as proof.";

const DECODED_COMMUNITY = {
  name: "community" as const,
  audience: "https://api.kitsunekollective.demo/community-lounge",
  status: "present" as const,
  payload: { sub: "auth0|abc", "https://claims.kitsunekollective.demo/osa/last_attempt": { threshold: "16plus", outcome: "not_of_age" } },
};
const DECODED_VAULT = {
  name: "vault" as const,
  audience: "https://api.kitsunekollective.demo/vault",
  status: "expired" as const,
  payload: { sub: "auth0|abc" },
};

function decodedView(props: Partial<Parameters<typeof DecodedTokensView>[0]> = {}): string {
  return renderToStaticMarkup(
    createElement(DecodedTokensView, {
      expanded: false,
      loading: false,
      error: false,
      tokens: null,
      onToggle: () => {},
      onCopy: () => {},
      ...props,
    }),
  ).replace(/&#x27;/g, "'");
}

test("Decoded Tokens is collapsed by default, named correctly, with the compliance note and no credential caption or token copy", () => {
  const html = decodedView();
  assert.match(html, /Decoded Tokens/);
  assert.doesNotMatch(html, /Raw Tokens|bearer|Do not share/);
  assert.match(html, /<details data-section="decoded-tokens"(?![^>]*\sopen)/);
  assert.ok(html.includes(NOTE_DECODED));
  assert.ok(html.includes("Cached token, as of last refresh"));
  assert.doesNotMatch(html, /data-decoded-token|<pre/);
});

test("expanded: caveat once, decoded JSON as plain text, second note only for a token with last_attempt and directly after its block", () => {
  const html = decodedView({ expanded: true, tokens: [DECODED_COMMUNITY, DECODED_VAULT] });
  assert.equal(html.split(CAVEAT).length - 1, 1);
  assert.match(html, /<pre data-decoded-token="community"/);
  assert.match(html, /<pre data-decoded-token="vault"/);
  assert.match(html, /&quot;sub&quot;: &quot;auth0\|abc&quot;/);
  assert.doesNotMatch(html, /&quot;header&quot;|&quot;alg&quot;/);
  assert.equal(html.split(NOTE_ATTEMPT).length - 1, 1);
  const community = html.match(/<div data-token-block="community"[^>]*>[\s\S]*?<\/pre>(<p[^>]*data-note="last-attempt"[^>]*>[^<]*<\/p>)?/);
  assert.ok(community);
  assert.ok(community[1], "second note directly after the community block");
  assert.match(html, /vault[\s\S]*expired/);
});

test("no emphasis or warning styling on the decoded block; Copy decoded JSON present, no token Copy button", () => {
  const html = decodedView({ expanded: true, tokens: [DECODED_COMMUNITY, DECODED_VAULT] });
  const blocks = [...html.matchAll(/<pre[^>]*>/g)].map((m) => m[0]);
  for (const tag of blocks) {
    assert.doesNotMatch(tag, /text-red|bg-red|amber|yellow|font-bold|font-semibold|status-/);
  }
  assert.doesNotMatch(html, /<mark|<strong|<b>|<em>/);
  assert.equal((html.match(/>Copy decoded JSON</g) ?? []).length, 2);
  assert.equal((html.match(/>Copy</g) ?? []).length, 0);
  assert.doesNotMatch(html, /href=|\/auth\/login|verify now|get verified/i);
});

test("no second note when no token carries last_attempt", () => {
  const html = decodedView({ expanded: true, tokens: [DECODED_VAULT] });
  assert.equal(html.includes(NOTE_ATTEMPT), false);
});

test("Decoded Tokens client behaviour: fetch only on click, cleared on collapse, no storage or HTML injection", () => {
  const src = read("components/DecodedTokensSection.tsx");
  assert.match(read("lib/auth/identityClient.ts"), /fetch\("\/api\/identity\/tokens"/);
  assert.match(src, /loadDecodedTokens\(\)/);
  assert.equal(/useEffect/.test(src), false);
  assert.match(src, /setTokens\(null\)/);
  assert.doesNotMatch(src, /dangerouslySetInnerHTML|localStorage|sessionStorage|document\.cookie/);
  assert.doesNotMatch(read("components/IdentityInspector.tsx"), /api\/identity\/tokens/);
  assert.match(src, /JSON\.stringify\(/);
  assert.doesNotMatch(src, /header:|\.header/);
});


test("the renderer never reads an unchecked response: the previously crashing state shape is not representable by loadIdentity", () => {
  const inspector = read("components/IdentityInspector.tsx");
  const decoded = read("components/DecodedTokensSection.tsx");
  assert.doesNotMatch(inspector + decoded, /as \{ (identity|tokens)|await response\.json\(\)\) as/);
  const state = { kind: "loaded", identity: null, tokens: TOKENS } as unknown as InspectorState;
  // A hand-built state without verifications is what crashed; the type and the boundary now forbid it,
  // and the section itself tolerates it.
  assert.doesNotThrow(() => render(state));
});

test("the panel header has no 'Cached' text; the Claims line above the rows still exists", () => {
  const inspector = read("components/IdentityInspector.tsx");
  assert.doesNotMatch(inspector, /FRESHNESS_LINE|Cached/);
  const html = render(LOADED);
  assert.match(html, /Cached, as of last refresh<\/p><ul data-list="claims"/);
  assert.equal(html.split("Cached, as of last refresh").length - 1, 1);
});

test("old Decoded Tokens preamble sentences are gone", () => {
  const html = decodedView();
  assert.doesNotMatch(html, /technical labels|route you to the right page|not statements about you|do not decide what you can see/);
});

test("Inquiry ID and other long record values truncate on one line and carry a title with the full value", () => {
  const html = render(LOADED);
  const inquiry = html.match(/<dd[^>]*>inq_AAA111<\/dd>/);
  assert.ok(inquiry);
  assert.match(inquiry[0], /class="[^"]*\btruncate\b[^"]*"/);
  assert.match(inquiry[0], /title="inq_AAA111"/);
  const types = html.match(/<dd[^>]*>verification\/connect-id<\/dd>/);
  assert.ok(types);
  assert.match(types[0], /\btruncate\b/);
  assert.match(types[0], /title="verification\/connect-id"/);
  assert.match(html, /<dl class="grid[^"]*min-w-0|grid-cols-\[auto_minmax\(0,1fr\)\]/);
});

// ---- Demo Reset (concept demo only; logged-in visitors only)

test("Demo Reset: collapsed section with Clear 16 / Clear 18 / Clear All, last in the logged-in panel", () => {
  for (const state of [LOADED, { kind: "loaded", verifications: [], identity: null, tokens: TOKENS } as InspectorState]) {
    const html = render(state);
    assert.match(html, /<details data-section="demo-reset"(?![^>]*\sopen)/);
    assert.match(html, /Demo Reset/);
    for (const [target, text] of [["16", "Clear 16"], ["18", "Clear 18"], ["all", "Clear All"]]) {
      assert.match(html, new RegExp(`<button[^>]*data-reset="${target}"[^>]*>${text}</button>`));
    }
    const resetAt = html.indexOf('data-section="demo-reset"');
    assert.ok(resetAt > html.indexOf('data-section="decoded-tokens"'));
  }
});

test("Demo Reset: absent when signed out, loading, and from the signed-out Claims card", () => {
  for (const state of [{ kind: "signed_out" }, { kind: "loading" }] as InspectorState[]) {
    assert.doesNotMatch(render(state), /demo-reset|Demo Reset|Clear 16|Clear All/);
  }
});

test("Demo Reset: buttons are disabled while a request is in flight, errors are shown, success navigates", () => {
  const src = read("components/DemoResetSection.tsx");
  assert.match(src, /disabled=\{pending\}/);
  assert.match(src, /window\.location\.assign\(result\.redirectTo\)/);
  assert.match(src, /role="alert"/);
  assert.match(src, /\[debug\] demoReset/);
  assert.match(read("components/IdentityPanelContent.tsx"), /<DemoResetSection \/>/);
});
