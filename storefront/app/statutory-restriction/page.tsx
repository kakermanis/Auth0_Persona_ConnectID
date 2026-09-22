/**
 * storefront/app/statutory-restriction/page.tsx
 *
 * Statutory-rejection interstitial, per docs/slice2a-design-note.md
 * Decision 5 ("Statutory-rejection interstitial") and
 * docs/KitsuneKollective_PRD.md Story 4: shown when a user fails Persona's
 * 16+ facial-liveness estimation. The Auth0 Post-Login Action
 * (auth0-specialist's scope) redirects here with a `reason` query param
 * (see docs/slice2a-auth0-dashboard-setup.md Step 6 for the known reason
 * codes) after `onContinuePostLogin` determines the check did not
 * confirm 16+ — this page does not itself talk to Auth0/Persona, it only
 * explains the outcome and offers next steps, per the design note:
 *   - return to Tier 0 (public store)
 *   - retry verification (navigate back to /community, which re-triggers
 *     the guard/step-up flow)
 *
 * Per Decision 5 / s 63F, the reason code is operational/audit metadata
 * (not PII) and is safe to render in plain text; no user personal data
 * flows through this query param.
 */
import Link from "next/link";

const REASON_MESSAGES: Record<string, string> = {
  missing_inquiry_id: "Verification could not be completed — no verification result was returned.",
  api_error: "Verification could not be completed due to a temporary error with our verification provider.",
  verification_not_completed: "Verification was not completed. This can happen if the check was abandoned or expired.",
  no_selfie_verification: "The verification check completed did not include the required facial liveness check.",
  validation_error: "An unexpected error occurred while validating your verification result.",
};

const DEFAULT_MESSAGE =
  "We were unable to confirm you meet the minimum age requirement for this area.";

export default async function StatutoryRestrictionPage({
  searchParams,
}: {
  searchParams: Promise<{ reason?: string }>;
}) {
  const { reason } = await searchParams;
  const message = (reason && REASON_MESSAGES[reason]) || DEFAULT_MESSAGE;

  return (
    <main className="mx-auto max-w-2xl p-8 text-center">
      <h1 className="text-3xl font-semibold">Age Verification Required</h1>
      <p className="mt-4 text-[var(--text-secondary)]">{message}</p>
      <p className="mt-4 text-sm text-[var(--text-secondary)]">
        Under Australia&apos;s Online Safety Act 2021 (Part 4A), the Community
        Fan Lounge is restricted to users who can be verified as 16 or
        older. Only the verification outcome — never your photo or personal
        details — is retained; raw biometric data is destroyed immediately
        by our verification provider.
      </p>
      <div className="mt-6 flex items-center justify-center gap-4">
        <Link href="/community" className="text-sm underline">
          Retry verification
        </Link>
        <Link href="/catalog" className="text-sm underline">
          &larr; Return to the public store
        </Link>
      </div>
      {reason && (
        <p className="mt-8 text-xs text-[var(--text-secondary)]">
          Reference code: <code>{reason}</code>
        </p>
      )}
    </main>
  );
}
