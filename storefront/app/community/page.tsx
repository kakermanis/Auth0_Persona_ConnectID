/**
 * storefront/app/community/page.tsx
 *
 * Slice 2a-ii route gate for the Tier 1 Community Fan Lounge (16+, Online
 * Safety Act Part 4A), per docs/slice2a-design-note.md Decision 2 and
 * criteria B and G, and docs/solutionArchitecture.md Principles 6, 8, 9.
 *
 * The website only DECIDES from token claims; the step-up itself (Persona
 * redirect, validation, app_metadata write, claim minting) is orchestrated
 * entirely by the Auth0 Post-Login Action. The guard
 * (lib/auth/session.ts#resolveVerification) lazily obtains the Community
 * audience access token and checks aud + scope + osa/claims['16plus_estimated'].
 *
 * Presentations (lib/auth/gatedPage.ts#selectGatedPage):
 *   - content: verified -> generic "you now have access" page. No
 *     social-feed UI (Slice 2b).
 *   - interstitial (page (i)): unauthenticated or level not held -> plain-
 *     language Online Safety Act explanation and per-method disclosure.
 *     No auto-redirect: the only route to Auth0/Persona is the user's click
 *     on "Agree and proceed", which goes to the SDK's /auth/login with the
 *     gated scope, audience and returnTo (Principle 6). An equal-weight "Go
 *     back to the storefront" link sits beside it.
 *   - retry (page (iii)): a recorded non-success hint -> the neutral "we
 *     couldn't complete the check, you can try again" message above the
 *     same page (i) interstitial. The hint is routing only, never shown or
 *     treated as verification.
 *   - unavailable: guard configuration error; fails closed, no way forward.
 *
 * Page (ii) (/age-check-not-confirmed) is deliberately NOT built until a
 * failing run has been observed (Open Question 6); page (iii) serves every
 * non-success outcome. Plain login and all other pages stay ungated.
 */
import Link from "next/link";
import { resolveVerification } from "@/lib/auth/session";
import { selectGatedPage, buildStepUpLoginHref } from "@/lib/auth/gatedPage";
import { resolveGateConfig } from "@/lib/auth/verificationConfig";

// Both actions share one class string so neither carries more weight.
const ACTION_CLASS = "inline-block rounded border px-4 py-2 text-sm underline";

export default async function CommunityPage() {
  const result = await resolveVerification("16plus");
  const page = selectGatedPage(result);

  if (page === "content") {
    return (
      <main className="mx-auto max-w-2xl p-8 text-center">
        <h1 className="text-3xl font-semibold">Community Lounge</h1>
        <p className="mt-4 text-[var(--text-secondary)]">
          You now have access to the community. Lounge content is coming in a
          future update.
        </p>
        <Link href="/catalog" className="mt-6 inline-block text-sm underline">
          &larr; Back to catalog
        </Link>
      </main>
    );
  }

  if (page === "unavailable") {
    return (
      <main className="mx-auto max-w-2xl p-8 text-center">
        <h1 className="text-3xl font-semibold">Community Lounge unavailable</h1>
        <p className="mt-4 text-[var(--text-secondary)]">
          This area is temporarily unavailable.
        </p>
        <Link href="/" className="mt-6 inline-block text-sm underline">
          Go back to the storefront
        </Link>
      </main>
    );
  }

  // The 16+ config has no failure mode; narrow for the type checker.
  const resolved = resolveGateConfig("16plus", {});
  if (!resolved.ok) {
    throw new Error("16plus gate configuration unavailable");
  }
  const loginHref = buildStepUpLoginHref(resolved.config);

  return (
    <main className="mx-auto max-w-2xl p-8">
      {page === "retry" && (
        <p role="status" className="mb-6 rounded border p-4 text-center">
          We couldn&apos;t complete the check. You can try again below.
        </p>
      )}

      <h1 className="text-3xl font-semibold text-center">
        Age check needed for the Community Lounge
      </h1>

      <p className="mt-4 text-[var(--text-secondary)]">
        Under Australia&apos;s Online Safety Act 2021 (Part 4A), social media
        services like the Community Lounge must take reasonable steps to
        stop people under 16 from having an account. To join, we need to
        check that you are 16 or older. You do not have to: you can decline
        and keep browsing the rest of the store.
      </p>

      <h2 className="mt-6 text-xl font-semibold">Who handles your data</h2>
      <p className="mt-2 text-[var(--text-secondary)]">
        The check is run by Persona, a third party. Persona (not this store)
        collects the biometric or document data described below. Persona
        destroys that data after the check. This site keeps only the
        result of the check (for a selfie this is an age estimate, not a
        verified age), the method you used, the inquiry ID and the date. The
        method is kept as a record of the choice you made; it is not used to
        decide access.
      </p>

      <h2 className="mt-6 text-xl font-semibold">Choose how to be checked</h2>
      <p className="mt-2 text-[var(--text-secondary)]">
        You pick one on Persona&apos;s page after you agree. All three are
        equal choices and none is selected for you.
      </p>
      <ul className="mt-3 space-y-3">
        <li data-method="selfie" className="rounded border p-4">
          <strong>Selfie age estimate.</strong> Persona collects a live
          selfie (photo or video) and uses it to estimate whether you are
          16 or older. This is an estimate, not proof of your age.
        </li>
        <li data-method="connectid" className="rounded border p-4">
          <strong>ConnectID.</strong> Persona collects, through your bank
          via ConnectID, a yes or no confirmation that you are 16 or older.
          You need an Australian bank account at a participating bank.
        </li>
        <li data-method="government_id" className="rounded border p-4">
          <strong>Government ID.</strong> Persona collects a photo of your
          government-issued identity document and, as part of checking it,
          may collect a selfie.
          <p
            data-notice="government-id-not-accepted"
            className="mt-2 text-sm"
          >
            Government ID is not yet accepted in this demo, and the check may
            not complete. You can use selfie or ConnectID instead.
          </p>
        </li>
      </ul>

      <div className="mt-8 flex items-center justify-center gap-4">
        <a href={loginHref} className={ACTION_CLASS}>
          Agree and proceed to verification
        </a>
        <Link href="/" className={ACTION_CLASS}>
          Go back to the storefront
        </Link>
      </div>
    </main>
  );
}
