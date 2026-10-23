/**
 * Catalog browse page — server component, no login required.
 *
 * Calls lib/store/catalog.ts directly (this IS a Next.js server
 * component, so it's fine for it to import lib/store; lib/store itself
 * just must never import back into Next.js). Constructs its
 * VerificationContext the same way the API route does, via
 * buildVerificationContext() — Slice 1b always resolves this to Tier
 * 0-only, no login required to browse.
 *
 * Cart/Sign-in links moved into the site-wide header (components/SiteHeader.tsx)
 * in Slice 1.5 — this page no longer renders its own nav.
 */

import { listCatalogItems } from "@/lib/store/catalog";
import { buildVerificationContext } from "@/lib/auth/verificationContext";
import { ProductCard } from "@/components/ProductCard";

export default async function CatalogPage() {
  const assurance = await buildVerificationContext();
  const items = listCatalogItems(assurance);

  return (
    <main className="mx-auto max-w-5xl p-8">
      <header className="mb-8">
        <h1 className="text-3xl font-semibold">Currently Available!</h1>
      </header>

      {items.length === 0 ? (
        <p>No items available.</p>
      ) : (
        <ul className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-6">
          {items.map((item) => (
            <ProductCard key={item.id} item={item} basePath="/catalog" />
          ))}
        </ul>
      )}
    </main>
  );
}
