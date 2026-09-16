"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { CartItem } from "@/lib/store/types";

type LoadState = "loading" | "unauthenticated" | "loaded" | "error";

export function CartView() {
  const [items, setItems] = useState<CartItem[]>([]);
  const [state, setState] = useState<LoadState>("loading");
  const [checkoutStatus, setCheckoutStatus] = useState<string | null>(null);
  const router = useRouter();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const res = await fetch("/api/cart");
      if (cancelled) return;
      if (res.status === 401) {
        setState("unauthenticated");
        return;
      }
      if (!res.ok) {
        setState("error");
        return;
      }
      const data = await res.json();
      if (cancelled) return;
      setItems(data.items);
      setState("loaded");
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleCheckout() {
    setCheckoutStatus("Placing order...");
    const res = await fetch("/api/checkout", { method: "POST" });
    if (res.status === 401) {
      setCheckoutStatus(null);
      router.push("/auth/login");
      return;
    }
    if (res.status === 400) {
      const data = await res.json();
      setCheckoutStatus(data.error ?? "Your cart is empty.");
      return;
    }
    if (!res.ok) {
      setCheckoutStatus("Checkout failed.");
      return;
    }
    const data = await res.json();
    setCheckoutStatus(
      `Order placed! Order ID: ${data.order.orderId}. Total: $${data.order.total.toFixed(2)}`,
    );
    setItems([]);
  }

  if (state === "loading") {
    return <p>Loading cart...</p>;
  }

  if (state === "unauthenticated") {
    return (
      <p>
        Sign in to view your cart.{" "}
        <a className="underline" href="/auth/login">
          Sign in
        </a>
      </p>
    );
  }

  if (state === "error") {
    return <p className="text-red-700 dark:text-red-400">Failed to load cart.</p>;
  }

  const total = items.reduce((sum, item) => sum + item.price * item.quantity, 0);

  return (
    <div>
      {items.length === 0 ? (
        <p>Your cart is empty.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {items.map((item, idx) => (
            <li
              key={`${item.catalogItemId}-${idx}`}
              className="border rounded p-3 flex justify-between"
            >
              <span>
                {item.name} &times; {item.quantity}
              </span>
              <span>${(item.price * item.quantity).toFixed(2)}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-4 font-semibold">Total: ${total.toFixed(2)}</p>
      <button
        onClick={handleCheckout}
        disabled={items.length === 0}
        className="mt-4 rounded bg-foreground text-background px-4 py-2 font-medium disabled:opacity-50"
      >
        Checkout
      </button>
      {checkoutStatus && <p className="mt-3 text-sm">{checkoutStatus}</p>}
    </div>
  );
}
