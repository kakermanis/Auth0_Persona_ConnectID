/**
 * storefront/components/GatedAreaPage.tsx
 *
 * Shared rendering for gated areas (/community = 16plus, /vault = 18plus),
 * per docs/slice2a-design-note.md Decision 2 and criteria B and G. One home
 * for the page (i)/(iii)/unavailable/content selection and markup; each
 * route supplies only its threshold and copy (GatedAreaCopy).
 *
 * The page only DECIDES from token claims (lib/auth/session.ts); the only
 * route to Auth0/Persona is the user's click on "Agree and proceed", which
 * goes to the SDK's /auth/login (lib/auth/gatedPage.ts).
 */
import type { ReactNode } from "react";
import Link from "next/link";
import { resolveVerification } from "@/lib/auth/session";
import { selectGatedPage, buildStepUpLoginHref } from "@/lib/auth/gatedPage";
import { resolveGateConfig, type Threshold } from "@/lib/auth/verificationConfig";

// Both actions share one class string so neither carries more weight.
const ACTION_CLASS = "inline-block rounded border px-4 py-2 text-sm underline";

export interface GatedAreaCopy {
  /** Heading of the verified and unavailable pages, e.g. "Community Lounge". */
  areaName: string;
  /** Minimum age in the interstitial copy, e.g. 16. */
  minAge: number;
  /** Interstitial heading. */
  interstitialHeading: string;
  /** Interstitial opening paragraph (statutory reason and decline option). */
  introText: string;
}

/** Renders the verified-only content; called ONLY when the guard says verified. */
export type GatedContent = () => ReactNode | Promise<ReactNode>;

/** Static verified placeholder page, used by areas that have no content yet. */
export function placeholderContent(areaName: string, text: string): GatedContent {
  return function renderPlaceholder() {
    return (
      <main className="mx-auto max-w-2xl p-8 text-center">
        <h1 className="text-3xl font-semibold">{areaName}</h1>
        <p className="mt-4 text-[var(--text-secondary)]">{text}</p>
        <Link href="/catalog" className="mt-6 inline-block text-sm underline">
          &larr; Back to catalog
        </Link>
      </main>
    );
  };
}

function UnavailablePage({ copy }: { copy: GatedAreaCopy }) {
  return (
    <main className="mx-auto max-w-2xl p-8 text-center">
      <h1 className="text-3xl font-semibold">{copy.areaName} unavailable</h1>
      <p className="mt-4 text-[var(--text-secondary)]">
        This area is temporarily unavailable.
      </p>
      <Link href="/" className="mt-6 inline-block text-sm underline">
        Go back to the storefront
      </Link>
    </main>
  );
}

function InterstitialPage(props: { copy: GatedAreaCopy; loginHref: string; isRetry: boolean }) {
  const { copy, loginHref, isRetry } = props;
  return (
    <main className="mx-auto max-w-2xl p-8">
      {isRetry && (
        <p role="status" className="mb-6 rounded border p-4 text-center">
          We couldn&apos;t complete the check. You can try again below.
        </p>
      )}

      <h1 className="text-3xl font-semibold text-center">{copy.interstitialHeading}</h1>

      <p className="mt-4 text-[var(--text-secondary)]">{copy.introText}</p>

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
          selfie (photo or video) and uses it to estimate whether you are{" "}
          {copy.minAge} or older. This is an estimate, not proof of your age.
        </li>
        <li data-method="connectid" className="rounded border p-4">
          <strong>ConnectID.</strong> Persona collects, through your bank
          via ConnectID, a yes or no confirmation that you are {copy.minAge}{" "}
          or older. You need an Australian bank account at a participating
          bank.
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

export async function renderGatedArea(threshold: Threshold, copy: GatedAreaCopy, content: GatedContent) {
  // DEBUG trail (remove before production): threshold and page only.
  console.log(`[debug] gatedArea: entry threshold=${threshold}`);
  const result = await resolveVerification(threshold);
  const page = selectGatedPage(result);

  if (page === "content") {
    // Gated data is read ONLY here, after the guard says verified.
    return content();
  }
  if (page === "unavailable") {
    return <UnavailablePage copy={copy} />;
  }

  const resolved = resolveGateConfig(threshold, { VAULT_MIN_LEVEL: process.env.VAULT_MIN_LEVEL });
  if (!resolved.ok) {
    // Cannot happen after a non-config_error result; fail closed anyway.
    console.log(`[debug] gatedArea: config unavailable threshold=${threshold}, unavailable page`);
    return <UnavailablePage copy={copy} />;
  }
  const loginHref = buildStepUpLoginHref(resolved.config);
  return <InterstitialPage copy={copy} loginHref={loginHref} isRetry={page === "retry"} />;
}
