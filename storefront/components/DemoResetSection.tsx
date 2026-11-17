"use client";

/**
 * storefront/components/DemoResetSection.tsx
 *
 * DEMO ONLY. Collapsed "Demo Reset" section at the bottom of the Identity
 * Inspector for signed-in visitors. Each button clears the user's own
 * verification (16+, 18+, or both) via POST /api/demo-reset, then sends the
 * browser to the fresh login the server names. No hint about what remains.
 * The [debug] lines are for live troubleshooting; remove before production.
 */
import { useState } from "react";
import { requestDemoReset, type DemoResetError } from "@/lib/demoReset/demoResetClient";
import { DEMO_RESET_BUTTONS, DEMO_RESET_ERRORS, DEMO_RESET_LABEL } from "@/lib/auth/identityLabels";

const CARD = "bg-[var(--bg-primary)] rounded border border-[var(--border-color)] p-4 space-y-3";

export function DemoResetSection() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<DemoResetError | null>(null);

  async function reset(target: "16" | "18" | "all") {
    console.log(`[debug] demoReset: click target=${target}`);
    setPending(true);
    setError(null);
    const result = await requestDemoReset(target);
    if (result.ok) {
      console.log("[debug] demoReset: navigating to fresh login");
      window.location.assign(result.redirectTo);
      return;
    }
    console.log(`[debug] demoReset: failed error=${result.error}`);
    setError(result.error);
    setPending(false);
  }

  return (
    <details data-section="demo-reset" className={CARD}>
      <summary className="cursor-pointer text-sm font-semibold">{DEMO_RESET_LABEL}</summary>
      <div className="mt-3 space-y-3">
        <div className="flex flex-wrap gap-2">
          {DEMO_RESET_BUTTONS.map((button) => (
            <button
              key={button.target}
              type="button"
              data-reset={button.target}
              disabled={pending}
              onClick={() => reset(button.target)}
              className="rounded border px-3 py-1 text-sm disabled:opacity-50"
            >
              {button.text}
            </button>
          ))}
        </div>
        {error !== null && (
          <p role="alert" className="text-sm">
            {DEMO_RESET_ERRORS[error]}
          </p>
        )}
      </div>
    </details>
  );
}
