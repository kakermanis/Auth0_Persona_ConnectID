"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

/**
 * Client component: posts to /api/cart to add an item.
 *
 * DECISION NOTE for testing-strategist/auth0-specialist (Slice 1b test
 * plan Area 4 flags this as needing an explicit decision rather than being
 * left unspecified): this implementation requires a session to add to
 * cart, matching /api/cart's route-level 401-if-unauthenticated behavior.
 * Rationale: carts are per-userId (docs/slice1a-design-note.md), and there
 * is no anonymous/session-scoped cart concept in this design at all — so
 * "add to cart" needs *some* resolved userId to key the cart by, even
 * though the design note only explicitly gates *checkout* on login.
 * storefront-engineer chose to require login for cart mutation as the
 * simplest consistent behavior; flag to auth0-specialist/testing-strategist
 * if a different behavior (e.g. anonymous session-scoped pre-login cart
 * that merges on login) is wanted instead — that would be a bigger design
 * change than Slice 1b's scope as currently written.
 */
export function AddToCartButton({ catalogItemId }: { catalogItemId: string }) {
  const [status, setStatus] = useState<"idle" | "adding" | "added" | "unauthenticated" | "error">(
    "idle",
  );
  const router = useRouter();

  async function handleAdd() {
    setStatus("adding");
    const res = await fetch("/api/cart", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ catalogItemId, quantity: 1 }),
    });
    if (res.status === 401) {
      setStatus("unauthenticated");
      return;
    }
    if (!res.ok) {
      setStatus("error");
      return;
    }
    setStatus("added");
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
      {status === "added" && (
        <p className="mt-2 text-sm text-green-700 dark:text-green-400">
          Added to cart.
        </p>
      )}
      {status === "unauthenticated" && (
        <p className="mt-2 text-sm">
          You need to sign in first.{" "}
          <button
            className="underline"
            onClick={() => router.push("/auth/login")}
          >
            Sign in
          </button>
        </p>
      )}
      {status === "error" && (
        <p className="mt-2 text-sm text-red-700 dark:text-red-400">
          Something went wrong adding this item.
        </p>
      )}
    </div>
  );
}
