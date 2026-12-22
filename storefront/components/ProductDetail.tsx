/**
 * storefront/components/ProductDetail.tsx
 *
 * Shared product detail view for /catalog/[id] and /vault/[id]: one
 * implementation taking a base path (docs/implementation/slice3b-design-note.md Decision
 * 3). Rated (Vault) items also show the badge and advisory line. Server
 * component; the add button is the shared AddToCartButton.
 */
import Image from "next/image";
import Link from "next/link";
import type { CatalogItem } from "@/lib/store/types";
import { AddToCartButton } from "@/components/AddToCartButton";
import { ContentBadge } from "@/components/ContentBadge";

export function ProductDetail(props: { item: CatalogItem; basePath: string; backLabel: string }) {
  const { item, basePath, backLabel } = props;
  return (
    <main className="mx-auto max-w-2xl p-8">
      <Link href={basePath} className="text-sm underline">
        &larr; {backLabel}
      </Link>
      <h1 className="text-3xl font-semibold mt-4">{item.name}</h1>
      <div className="relative mt-4 w-full max-w-sm aspect-square rounded-lg overflow-hidden bg-[var(--bg-primary)]">
        <Image
          src={item.imageUrl}
          alt={item.name}
          fill
          className="object-contain"
          sizes="(min-width: 640px) 384px, 100vw"
          priority
        />
      </div>
      <div className="mt-4">
        <ContentBadge item={item} />
      </div>
      <p className="mt-4 text-zinc-700 dark:text-zinc-300">{item.description}</p>
      <p className="mt-4 text-xl font-semibold">${item.price.toFixed(2)}</p>
      <AddToCartButton catalogItemId={item.id} resumePath={basePath} />
    </main>
  );
}
