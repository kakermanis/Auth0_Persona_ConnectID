/**
 * Catalog browse page — server component, no login required.
 *
 * Calls lib/store/catalog.ts directly (this IS a Next.js server
 * component, so it's fine for it to import lib/store; lib/store itself
 * just must never import back into Next.js). Constructs its
 * VerificationContext the same way the API route does, via
 * buildVerificationContext() — Slice 1b always resolves this to Tier
 * 0-only, no login required to browse.
 */

import Link from "next/link";
import { listCatalogItems } from "@/lib/store/catalog";
import { buildVerificationContext } from "@/lib/auth/verificationContext";

export default function CatalogPage() {
  const assurance = buildVerificationContext();
  const items = listCatalogItems(assurance);

  return (
    <main className="mx-auto max-w-5xl p-8">
      <header className="mb-8 flex items-center justify-between">
        <h1 className="text-3xl font-semibold">Kitsune Kollectables — Catalog</h1>
        <nav className="flex gap-4 text-sm">
          <Link href="/cart" className="underline">
            Cart
          </Link>
          <Link href="/auth/login" className="underline">
            Sign in
          </Link>
        </nav>
      </header>

      {items.length === 0 ? (
        <p>No items available.</p>
      ) : (
        <ul className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-6">
          {items.map((item) => (
            <li
              key={item.id}
              className="border rounded-lg p-4 flex flex-col gap-2"
            >
              <h2 className="font-medium">{item.name}</h2>
              <p className="text-sm text-zinc-600 dark:text-zinc-400 line-clamp-3">
                {item.description}
              </p>
              <p className="font-semibold">${item.price.toFixed(2)}</p>
              <Link
                href={`/catalog/${item.id}`}
                className="mt-2 text-sm underline"
              >
                View details
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
