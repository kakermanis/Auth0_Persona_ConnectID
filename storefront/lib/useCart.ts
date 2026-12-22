"use client";

/**
 * storefront/lib/useCart.ts
 *
 * Client-side hook that abstracts over both authenticated (API-backed) and
 * anonymous (localStorage-backed) cart modes.
 *
 * Per docs/implementation/slice1_5-notes.md Decision 3:
 *   - If logged in: delegates to POST/GET /api/cart.
 *   - If anonymous: reads/writes localStorage key 'kitsune_anonymous_cart'.
 *   - Exposes a unified interface (addToCart, cartItems, cartCount, loading).
 */

import { useState, useEffect, useCallback } from "react";
import { useUser } from "@auth0/nextjs-auth0/client";
import type { CartItem } from "@/lib/store/types";

export interface AnonymousCartItem {
  catalogItemId: string;
  quantity: number;
}

export interface UseCartReturn {
  cartItems: CartItem[];
  anonymousItems: AnonymousCartItem[];
  cartCount: number;
  loading: boolean;
  error: string | null;
  addToCart: (catalogItemId: string, quantity: number) => Promise<void>;
  removeFromCart: (catalogItemId: string) => Promise<void>;
  clearCart: () => void;
}

const ANON_CART_KEY = "kitsune_anonymous_cart";

export function useCart(): UseCartReturn {
  const { user, isLoading: userLoading } = useUser();
  const [cartItems, setCartItems] = useState<CartItem[]>([]);
  const [anonymousItems, setAnonymousItems] = useState<AnonymousCartItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Load cart on mount and whenever auth state changes
  useEffect(() => {
    let cancelled = false;

    async function loadCart() {
      setLoading(true);
      setError(null);

      if (!user && userLoading) {
        // Still loading auth state
        return;
      }

      if (user) {
        // Authenticated: fetch from API
        try {
          const res = await fetch("/api/cart");
          if (cancelled) return;

          if (res.status === 401) {
            setCartItems([]);
            return;
          }

          if (!res.ok) {
            setError("Failed to load cart");
            setCartItems([]);
            return;
          }

          const data = await res.json();
          setCartItems(data.items ?? []);
        } catch (err) {
          if (!cancelled) {
            setError("Failed to load cart");
            setCartItems([]);
          }
        }
      } else {
        // Anonymous: load from localStorage
        try {
          const stored = localStorage.getItem(ANON_CART_KEY);
          const items = stored ? JSON.parse(stored) : [];
          if (!cancelled) {
            setAnonymousItems(items);
          }
        } catch (err) {
          if (!cancelled) {
            setError("Failed to load local cart");
            setAnonymousItems([]);
          }
        }
      }

      if (!cancelled) {
        setLoading(false);
      }
    }

    loadCart();

    return () => {
      cancelled = true;
    };
  }, [user, userLoading]);

  const addToCart = useCallback(
    async (catalogItemId: string, quantity: number) => {
      if (user) {
        // Authenticated: call API
        const res = await fetch("/api/cart", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ catalogItemId, quantity }),
        });

        if (!res.ok) {
          throw new Error(`Failed to add to cart: ${res.status}`);
        }

        const data = await res.json();
        setCartItems(data.items ?? []);
      } else {
        // Anonymous: update localStorage
        const stored = localStorage.getItem(ANON_CART_KEY);
        const items: AnonymousCartItem[] = stored ? JSON.parse(stored) : [];

        const existing = items.find((item) => item.catalogItemId === catalogItemId);
        if (existing) {
          existing.quantity += quantity;
        } else {
          items.push({ catalogItemId, quantity });
        }

        localStorage.setItem(ANON_CART_KEY, JSON.stringify(items));
        setAnonymousItems(items);
      }
    },
    [user]
  );

  const removeFromCart = useCallback(
    async (catalogItemId: string) => {
      if (user) {
        // For authenticated users, we'd need a DELETE endpoint or similar
        // For now, this is a placeholder — the current API doesn't support removal
        throw new Error("Cart removal not yet implemented");
      } else {
        // Anonymous: update localStorage
        const stored = localStorage.getItem(ANON_CART_KEY);
        const items: AnonymousCartItem[] = stored ? JSON.parse(stored) : [];
        const filtered = items.filter((item) => item.catalogItemId !== catalogItemId);
        localStorage.setItem(ANON_CART_KEY, JSON.stringify(filtered));
        setAnonymousItems(filtered);
      }
    },
    [user]
  );

  const clearCart = useCallback(() => {
    if (!user) {
      localStorage.removeItem(ANON_CART_KEY);
      setAnonymousItems([]);
    }
  }, [user]);

  // For display purposes, compute total cart count
  const cartCount = user
    ? cartItems.reduce((sum, item) => sum + item.quantity, 0)
    : anonymousItems.reduce((sum, item) => sum + item.quantity, 0);

  return {
    cartItems,
    anonymousItems,
    cartCount,
    loading: loading || userLoading,
    error,
    addToCart,
    removeFromCart,
    clearCart,
  };
}
