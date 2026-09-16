/**
 * Placeholder for the Tier 1 Community Fan Lounge (Slice 2). Header's
 * "Community" link points here so it's never a broken link before that
 * slice's route-gated build-out lands — see docs/buildPlan.md Slice 2a/2b.
 */
import Link from "next/link";

export default function CommunityPlaceholderPage() {
  return (
    <main className="mx-auto max-w-2xl p-8 text-center">
      <h1 className="text-3xl font-semibold">Community Lounge</h1>
      <p className="mt-4 text-[var(--text-secondary)]">
        Coming soon. The Fan Lounge (16+ verified) launches in a future
        update.
      </p>
      <Link href="/catalog" className="mt-6 inline-block text-sm underline">
        &larr; Back to catalog
      </Link>
    </main>
  );
}
