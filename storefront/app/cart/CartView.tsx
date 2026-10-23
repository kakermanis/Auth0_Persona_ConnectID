"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { useRouter, usePathname } from "next/navigation";
import { useUser } from "@auth0/nextjs-auth0/client";
import { useCart } from "@/lib/useCart";
import type { CartItem } from "@/lib/store/types";
import { CartLineBadge } from "@/components/ContentBadge";

type LoadState = "loading" | "loaded" | "error";

interface DisplayCartItem extends CartItem {
  imageUrl?: string;
}

export function CartView() {
  const [displayItems, setDisplayItems] = useState<DisplayCartItem[]>([]);
  const [state, setState] = useState<LoadState>("loading");
  const [imagesByItemId, setImagesByItemId] = useState<Record<string, string>>({});
  const router = useRouter();
  const pathname = usePathname();
  const { user, isLoading: userLoading } = useUser();
  const { cartItems, anonymousItems, loading: cartLoading, error: cartError } = useCart();

  useEffect(() => {
    let cancelled = false;

    async function loadCart() {
      if (userLoading || cartLoading) {
        setState("loading");
        return;
      }

      try {
        // Determine which cart to display
        const items = user ? cartItems : anonymousItems.map((item) => ({
          catalogItemId: item.catalogItemId,
          name: "", // We'll fill this in after catalog lookup
          price: 0,
          quantity: item.quantity,
          addedAt: new Date().toISOString(),
        })) as CartItem[];

        // Load catalog to get images and names for anonymous items
        const catalogRes = await fetch("/api/catalog");
        if (cancelled) return;

        if (!catalogRes.ok) {
          setState("error");
          return;
        }

        const catalogData = await catalogRes.json();
        const imageMap: Record<string, string> = {};
        const itemMap: Record<string, { name: string; price: number; imageUrl: string }> = {};

        for (const catalogItem of catalogData.items ?? []) {
          imageMap[catalogItem.id] = catalogItem.imageUrl;
          itemMap[catalogItem.id] = {
            name: catalogItem.name,
            price: catalogItem.price,
            imageUrl: catalogItem.imageUrl,
          };
        }

        if (!cancelled) {
          setImagesByItemId(imageMap);

          // If anonymous, fill in names and prices from catalog
          if (!user && anonymousItems.length > 0) {
            const enrichedItems = anonymousItems.map((item) => {
              const catalogInfo = itemMap[item.catalogItemId];
              return {
                catalogItemId: item.catalogItemId,
                name: catalogInfo?.name ?? "Unknown Item",
                price: catalogInfo?.price ?? 0,
                quantity: item.quantity,
                addedAt: new Date().toISOString(),
              };
            });
            setDisplayItems(enrichedItems);
          } else {
            setDisplayItems(cartItems);
          }

          setState("loaded");
        }
      } catch (err) {
        if (!cancelled) {
          setState("error");
        }
      }
    }

    loadCart();

    return () => {
      cancelled = true;
    };
  }, [user, userLoading, cartItems, anonymousItems, cartLoading]);

  function handleCheckout() {
    router.push("/checkout/payment");
  }

  if (state === "loading") {
    return <p>Loading cart...</p>;
  }

  if (state === "error") {
    return <p style={{ color: "var(--accent-crimson)" }}>Failed to load cart.</p>;
  }

  const total = displayItems.reduce((sum, item) => sum + item.price * item.quantity, 0);

  return (
    <div>
      {displayItems.length === 0 ? (
        <p>Your cart is empty.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {displayItems.map((item, idx) => {
            const imageUrl = imagesByItemId[item.catalogItemId];
            return (
              <li
                key={`${item.catalogItemId}-${idx}`}
                className="border rounded p-3 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3">
                  {imageUrl ? (
                    <div className="relative w-14 h-14 shrink-0 rounded overflow-hidden bg-[var(--bg-primary)]">
                      <Image src={imageUrl} alt={item.name} fill className="object-contain" sizes="56px" />
                    </div>
                  ) : (
                    <div className="w-14 h-14 shrink-0 rounded bg-[var(--bg-primary)]" />
                  )}
                  <div>
                    <span>
                      {item.name} &times; {item.quantity}
                    </span>
                    <CartLineBadge item={item} />
                  </div>
                </div>
                <span>${(item.price * item.quantity).toFixed(2)}</span>
              </li>
            );
          })}
        </ul>
      )}
      <p className="mt-4 font-semibold">Total: ${total.toFixed(2)}</p>
      <button
        onClick={handleCheckout}
        disabled={displayItems.length === 0}
        className="mt-4 rounded bg-foreground text-background px-4 py-2 font-medium disabled:opacity-50"
      >
        Checkout
      </button>
    </div>
  );
}
