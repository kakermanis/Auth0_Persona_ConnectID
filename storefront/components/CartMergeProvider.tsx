"use client";

/**
 * storefront/components/CartMergeProvider.tsx
 *
 * Simple client-side wrapper that calls the anonymous cart merge effect.
 * This component is placed in the layout so the merge runs once per app load.
 */

import { useAnonymousCartMerge } from "@/lib/useAnonymousCartMerge";

export function CartMergeProvider({ children }: { children: React.ReactNode }) {
  // Run the merge effect
  useAnonymousCartMerge();

  return <>{children}</>;
}
