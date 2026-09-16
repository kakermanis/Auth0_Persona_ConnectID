/**
 * Product detail page — server component, no login required to view.
 * "Add to cart" is a client-side form that posts to /api/cart, which
 * itself enforces the login gate for cart mutation... actually per the
 * design note, browsing/cart-adding isn't gated on login the way checkout
 * is (see docs/slice1a-design-note.md — only checkout requires a logged
 * -in user). The /api/cart route still requires a session today (see its
 * implementation) so this page surfaces a sign-in prompt if that call
 * fails with 401.
 */

import { notFound } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import { getCatalogItem } from "@/lib/store/catalog";
import { buildVerificationContext } from "@/lib/auth/verificationContext";
import { AddToCartButton } from "./AddToCartButton";

export default async function CatalogItemPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const assurance = buildVerificationContext();
  const item = getCatalogItem(id, assurance);

  if (!item) {
    notFound();
  }

  return (
    <main className="mx-auto max-w-2xl p-8">
      <Link href="/catalog" className="text-sm underline">
        &larr; Back to catalog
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
      <p className="mt-4 text-zinc-700 dark:text-zinc-300">{item.description}</p>
      <p className="mt-4 text-xl font-semibold">${item.price.toFixed(2)}</p>
      <AddToCartButton catalogItemId={item.id} />
    </main>
  );
}
