"use client";

/**
 * storefront/lib/useAnonymousCartMerge.ts
 *
 * Client-side effect hook that merges an anonymous (localStorage) cart into
 * the authenticated server-side cart on login.
 *
 * Per docs/implementation/slice1_5-notes.md Decision 3:
 *   - Trigger: On mount or when auth state changes, check if authenticated
 *     AND localStorage non-empty.
 *   - Execution: For each item in localStorage, call POST /api/cart once.
 *     The API's append semantics means quantities sum on repeat calls.
 *   - Completion: After all items are added, clear localStorage.
 *   - Error handling: If any API call fails, preserve localStorage for retry.
 *
 * This hook is called from a high-level component (e.g., layout or a
 * dedicated provider) to ensure it runs once per app load.
 */

import { useEffect, useRef } from "react";
import { useUser } from "@auth0/nextjs-auth0/client";
import type { AnonymousCartItem } from "./useCart";

const ANON_CART_KEY = "kitsune_anonymous_cart";

export function useAnonymousCartMerge(): void {
  const { user, isLoading: userLoading } = useUser();
  const mergeInProgressRef = useRef(false);

  useEffect(() => {
    async function performMerge() {
      // Only run if user is fully loaded and logged in
      if (userLoading || !user) {
        return;
      }

      // Prevent duplicate merges (e.g., from strict mode or fast re-mounts)
      if (mergeInProgressRef.current) {
        return;
      }

      try {
        const stored = localStorage.getItem(ANON_CART_KEY);
        if (!stored) {
          return;
        }

        const items: AnonymousCartItem[] = JSON.parse(stored);
        if (items.length === 0) {
          return;
        }

        // Mark merge as in progress
        mergeInProgressRef.current = true;

        // Merge each item via the API
        let allSucceeded = true;
        for (const item of items) {
          try {
            const res = await fetch("/api/cart", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                catalogItemId: item.catalogItemId,
                quantity: item.quantity,
              }),
            });

            if (!res.ok) {
              allSucceeded = false;
              break;
            }
          } catch (err) {
            allSucceeded = false;
            break;
          }
        }

        // Clear localStorage only if all API calls succeeded
        if (allSucceeded) {
          localStorage.removeItem(ANON_CART_KEY);
        }
      } catch (err) {
        // JSON parse error or similar — preserve localStorage for retry
      } finally {
        mergeInProgressRef.current = false;
      }
    }

    performMerge();
  }, [user, userLoading]);
}
