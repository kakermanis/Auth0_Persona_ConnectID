/**
 * storefront/lib/demoReset/demoResetClient.ts
 *
 * DEMO ONLY. Browser-side helper for POST /api/demo-reset. Sends only the
 * target, accepts only a same-site path as the redirect, and maps every
 * failure to a closed error code (the wording lives in identityLabels.ts).
 */
import type { ResetTarget } from "@/lib/demoReset/removeLevels";

export type DemoResetError = "rate_limited" | "not_configured" | "failed";
export type DemoResetOutcome = { ok: true; redirectTo: string } | { ok: false; error: DemoResetError };

function isSameSitePath(value: unknown): value is string {
  return typeof value === "string" && value.startsWith("/") && !value.startsWith("//");
}

function knownError(value: unknown): DemoResetError {
  if (value === "rate_limited" || value === "not_configured") {
    return value;
  }
  return "failed";
}

export async function requestDemoReset(target: ResetTarget): Promise<DemoResetOutcome> {
  console.log(`[debug] demoReset.client: request target=${target}`);
  try {
    const response = await fetch("/api/demo-reset", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ target }),
    });
    const body = await response.json().catch(() => null);
    if (response.ok && body?.ok === true && isSameSitePath(body.redirectTo)) {
      console.log("[debug] demoReset.client: ok, redirect accepted");
      return { ok: true, redirectTo: body.redirectTo };
    }
    const error = response.ok ? "failed" : knownError(body?.error);
    console.log(`[debug] demoReset.client: failed status=${response.status} error=${error}`);
    return { ok: false, error };
  } catch {
    console.log("[debug] demoReset.client: network failure");
    return { ok: false, error: "failed" };
  }
}
