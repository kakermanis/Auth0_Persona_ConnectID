"use client";

/**
 * storefront/components/ProductCard.tsx
 *
 * Shared product card for the store catalog (/catalog) and the Vault
 * (/vault): one implementation that takes a base path, so the Vault does
 * not carry a copy (docs/implementation/slice3b-design-note.md Decision 3). A rated item
 * (Vault only) also shows the "R18+" badge and the "Consumer advice: ..."
 * line; items without a rating render exactly as before.
 *
 * Client component for a single catalog card (Slice 1.5 requirement #4,
 * docs/buildPlan.md): shows the item's image and an "Add to Cart" button
 * directly on the card, in addition to the existing "View details" link.
 *
 * Per docs/implementation/slice1_5-notes.md Decision 3: now uses the unified useCart() hook,
 * which handles both authenticated and anonymous carts transparently.
 * Add-to-cart works immediately without requiring login — items are stored
 * in localStorage if anonymous and will be merged when the user logs in.
 */
import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useCart } from "@/lib/useCart";
import type { CatalogItem } from "@/lib/store/types";
import { ContentBadge } from "@/components/ContentBadge";

type AddStatus = "idle" | "adding" | "added" | "error";

export function ProductCard({ item, basePath }: { item: CatalogItem; basePath: string }) {
  const [status, setStatus] = useState<AddStatus>("idle");
  const { addToCart } = useCart();

  async function handleAdd() {
    setStatus("adding");
    try {
      await addToCart(item.id, 1);
      setStatus("added");
    } catch (err) {
      setStatus("error");
    }
  }

  return (
    <li className="border rounded-lg p-4 flex flex-col gap-2">
      <div className="relative w-full aspect-square rounded overflow-hidden bg-[var(--bg-primary)]">
        <Image
          src={item.imageUrl}
          alt={item.name}
          fill
          className="object-contain"
          sizes="(min-width: 768px) 33vw, (min-width: 640px) 50vw, 100vw"
        />
      </div>
      <h2 className="font-medium">{item.name}</h2>
      <p className="text-sm line-clamp-3" style={{ color: "var(--text-secondary)" }}>
        {item.description}
      </p>
      <p className="font-semibold">${item.price.toFixed(2)}</p>
      <ContentBadge item={item} />

      <div className="mt-1 flex items-center gap-3">
        <button
          onClick={handleAdd}
          disabled={status === "adding"}
          className="rounded bg-foreground text-background px-3 py-1.5 text-sm font-medium disabled:opacity-50"
        >
          {status === "adding" ? "Adding..." : "Add to cart"}
        </button>
        <Link href={`${basePath}/${item.id}`} className="text-sm underline">
          View details
        </Link>
      </div>

      {status === "added" && (
        <p className="text-sm" style={{ color: "var(--accent-crimson)" }}>Added to cart.</p>
      )}
      {status === "error" && (
        <p className="text-sm" style={{ color: "var(--accent-crimson)" }}>
          Something went wrong adding this item.
        </p>
      )}
    </li>
  );
}
