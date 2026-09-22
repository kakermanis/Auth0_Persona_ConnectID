/**
 * storefront/app/community/page.tsx
 *
 * Slice 2a-ii route gate for the Tier 1 Community Fan Lounge, per
 * docs/slice2a-design-note.md ("Implications for Slice 2a-ii
 * Implementation") and docs/solutionArchitecture.md Principle 6
 * (post-login return-to-origin) and Principle 8 (resource-server/audience
 * boundary — the Community Lounge API access token, not the ID token,
 * carries the namespaced OSA claims this gate checks).
 *
 * This is the thin backstop the design note describes: the real step-up
 * choreography (redirect to Persona, back-channel validation, writing
 * app_metadata, minting the namespaced claims) lives in the Auth0
 * Post-Login Action (auth0-specialist's scope, per
 * docs/slice2a-auth0-dashboard-setup.md) — this page only decides, from
 * the already-issued Community Lounge API access token, whether to let
 * the request through or send it to step-up / rejection.
 *
 * Three outcomes (see lib/auth/session.ts#resolveCommunityVerification):
 *   - "unauthenticated": no session at all -> render an in-page
 *     interstitial explaining the OSA 16+ requirement, with a single
 *     explicit button/link the user must click to begin step-up. Only on
 *     click does the browser navigate to /auth/login, requesting the
 *     Community Lounge audience/scope via `audience` and `scope` query
 *     parameters (forwarded to Auth0's /authorize as authorization
 *     parameters by the SDK's login route - see lib/auth0.ts's Auth0Client
 *     / the SDK's handleLogin, which passes through any query param other
 *     than returnTo/challengeMode/max_age), with `returnTo` set to this
 *     page per Principle 6.
 *   - "insufficient": session exists but lacks the 16+ estimated claim (or
 *     higher) on the Community Lounge access token -> same in-page
 *     interstitial and click-through /auth/login URL. The Post-Login
 *     Action (not this page) is what actually routes an
 *     insufficiently-verified, already-logged-in user onward to Persona.
 *   - "verified": render the Lounge. Real content is Slice 2b's scope;
 *     this is a placeholder confirming the gate passed.
 *
 * Per docs/slice2a-design-note.md Decision 2 / "Implications for Slice
 * 2a-ii Implementation": the interstitial is rendered directly on
 * /community rather than an automatic redirect(), so the user gets a
 * plain-language explanation and an explicit, deliberate click before any
 * navigation to Auth0/Persona occurs. The step-up trigger is the requested
 * Community Lounge audience/scope (not acr_values per the 2026-09-22
 * decision correction), which determines whether the Auth0 Post-Login
 * Action's verification gate runs. This is distinct from
 * /statutory-restriction (app/statutory-restriction/page.tsx), which
 * explains a post-verification *failure* rather than the pre-verification
 * rationale — the two pages must not be merged.
 *
 * Content behind the gate (Slice 2b) is out of scope here.
 */
import Link from "next/link";
import { resolveCommunityVerification } from "@/lib/auth/session";

function buildStepUpLoginUrl(): string {
  const params = new URLSearchParams({
    returnTo: "/community",
    audience: "https://api.kitsunekollective.demo/community-lounge",
    scope: "openid profile read:community_lounge write:community_lounge",
  });
  return `/auth/login?${params.toString()}`;
}

export default async function CommunityPage() {
  const status = await resolveCommunityVerification();

  if (status === "unauthenticated" || status === "insufficient") {
    return (
      <main className="mx-auto max-w-2xl p-8 text-center">
        <h1 className="text-3xl font-semibold">Verify Your Age to Continue</h1>
        <p className="mt-4 text-[var(--text-secondary)]">
          Under Australia&apos;s Online Safety Act 2021 (Part 4A), the
          Community Fan Lounge is an age-restricted social space: to join,
          we need to confirm you&apos;re 16 or older. Clicking below will
          take you to a quick, one-time facial age-estimation check — no
          document or account details are required, and no photo or
          biometric data is kept afterwards.
        </p>
        <Link
          href={buildStepUpLoginUrl()}
          className="mt-6 inline-block text-sm underline"
        >
          Verify my age to enter the Lounge
        </Link>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-2xl p-8 text-center">
      <h1 className="text-3xl font-semibold">Community Lounge</h1>
      <p className="mt-4 text-[var(--text-secondary)]">
        Verified — welcome to the Fan Lounge (16+ estimated). Lounge content
        itself is a future update (Slice 2b).
      </p>
      <Link href="/catalog" className="mt-6 inline-block text-sm underline">
        &larr; Back to catalog
      </Link>
    </main>
  );
}
