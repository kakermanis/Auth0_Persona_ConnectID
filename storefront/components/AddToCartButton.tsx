"use client";

import { useState } from "react";
import Link from "next/link";
import { useCart } from "@/lib/useCart";

/**
 * Client component: adds an item to the user's cart.
 *
 * Per docs/implementation/slice1_5-notes.md Decision 3: uses the unified useCart() hook,
 * which handles both authenticated (API) and anonymous (localStorage) modes.
 * Add-to-cart works immediately without requiring login — items are stored
 * in localStorage if anonymous and will be merged when the user logs in.
 *
 * Slice 1.5 addition (docs/buildPlan.md requirement #5): once the add
 * succeeds, the "Add to cart" button disappears and is replaced with
 * "Resume Shopping" (-> /catalog) and "Check out" (-> /cart) options.
 */
export function AddToCartButton({
  catalogItemId,
  resumePath = "/catalog",
}: {
  catalogItemId: string;
  /** Where "Resume Shopping" goes: /catalog for the store, /vault for the Vault. */
  resumePath?: string;
}) {
  const [status, setStatus] = useState<"idle" | "adding" | "added" | "error">("idle");
  const { addToCart } = useCart();

  async function handleAdd() {
    setStatus("adding");
    try {
      await addToCart(catalogItemId, 1);
      setStatus("added");
    } catch (err) {
      setStatus("error");
    }
  }

  if (status === "added") {
    return (
      <div className="mt-6 flex items-center gap-3">
        <Link
          href={resumePath}
          className="rounded border border-foreground px-4 py-2 font-medium"
        >
          Resume Shopping
        </Link>
        <Link
          href="/cart"
          className="rounded bg-foreground text-background px-4 py-2 font-medium"
        >
          Check out
        </Link>
      </div>
    );
  }

  return (
    <div className="mt-6">
      <button
        onClick={handleAdd}
        disabled={status === "adding"}
        className="rounded bg-foreground text-background px-4 py-2 font-medium disabled:opacity-50"
      >
        {status === "adding" ? "Adding..." : "Add to cart"}
      </button>
      {status === "error" && (
        <p className="mt-2 text-sm text-red-700 dark:text-red-400">
          Something went wrong adding this item.
        </p>
      )}
    </div>
  );
}
