/**
 * Placeholder for the Tier 2 Collector's Vault (Slice 3). Header's
 * "Vault" link points here so it's never a broken link before that
 * slice's route-gated build-out lands — see docs/buildPlan.md Slice 3a/3b.
 */
import Link from "next/link";

export default function VaultPlaceholderPage() {
  return (
    <main className="mx-auto max-w-2xl p-8 text-center">
      <h1 className="text-3xl font-semibold">Collector&apos;s Vault</h1>
      <p className="mt-4 text-[var(--text-secondary)]">
        Coming soon. The Vault (18+ verified) launches in a future update.
      </p>
      <Link href="/catalog" className="mt-6 inline-block text-sm underline">
        &larr; Back to catalog
      </Link>
    </main>
  );
}
