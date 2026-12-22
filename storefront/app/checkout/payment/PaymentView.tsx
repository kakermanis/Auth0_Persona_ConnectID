"use client";

/**
 * storefront/app/checkout/payment/PaymentView.tsx
 *
 * Mock payment/confirmation step (Slice 1.5, docs/implementation/slice1_5-notes.md
 * Decision 2). This is the seam a future CIBA integration will slot into:
 * today, "Confirm Payment" immediately calls POST /api/checkout/confirm;
 * later, this same button press would kick off an out-of-band push +
 * poll against Auth0, ending in the same confirm call. No auto-proceeding
 * delay — the explicit button press is what stands in for a real
 * approval-on-a-second-device step.
 *
 * Loads the current cart (GET /api/cart) purely to show an order summary
 * and total; it does NOT send cart contents to the confirm endpoint —
 * /api/checkout/confirm derives the order solely from the server-side
 * persisted cart, same as the old /api/checkout route did.
 */
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { CartItem } from "@/lib/store/types";
import { CartLineBadge } from "@/components/ContentBadge";

type LoadState = "loading" | "unauthenticated" | "loaded" | "empty" | "error";
type ConfirmState = "idle" | "confirming" | "confirmed" | "error";

export function PaymentView() {
  const [items, setItems] = useState<CartItem[]>([]);
  const [loadState, setLoadState] = useState<LoadState>("loading");
  const [confirmState, setConfirmState] = useState<ConfirmState>("idle");
  const [refusal, setRefusal] = useState<{ message: string; redirectTo: string } | null>(null);
  const [order, setOrder] = useState<{ orderId: string; total: number } | null>(null);
  const router = useRouter();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const res = await fetch("/api/cart");
      if (cancelled) return;
      if (res.status === 401) {
        setLoadState("unauthenticated");
        return;
      }
      if (!res.ok) {
        setLoadState("error");
        return;
      }
      const data = await res.json();
      if (cancelled) return;
      if (!data.items || data.items.length === 0) {
        setLoadState("empty");
        return;
      }
      setItems(data.items);
      setLoadState("loaded");
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleConfirmPayment() {
    setConfirmState("confirming");
    const res = await fetch("/api/checkout/confirm", { method: "POST" });
    if (res.status === 401) {
      router.push(`/auth/login?returnTo=${encodeURIComponent(window.location.pathname)}`);
      return;
    }
    if (res.status === 403) {
      const refusal = await res.json();
      setRefusal({ message: String(refusal.error), redirectTo: String(refusal.redirectTo ?? "/vault") });
      setConfirmState("error");
      return;
    }
    if (!res.ok) {
      setConfirmState("error");
      return;
    }
    const data = await res.json();
    setOrder({ orderId: data.order.orderId, total: data.order.total });
    setConfirmState("confirmed");
  }

  if (loadState === "loading") {
    return <p>Loading order summary...</p>;
  }

  if (loadState === "unauthenticated") {
    return (
      <p>
        Sign in to continue to payment.{" "}
        <a className="underline" href={`/auth/login?returnTo=${encodeURIComponent(window.location.pathname)}`}>
          Sign in
        </a>
      </p>
    );
  }

  if (loadState === "error") {
    return <p style={{ color: "var(--accent-crimson)" }}>Failed to load your cart.</p>;
  }

  if (loadState === "empty" && confirmState !== "confirmed") {
    return <p>Your cart is empty — nothing to pay for yet.</p>;
  }

  if (confirmState === "confirmed" && order) {
    return (
      <div>
        <h2 className="text-xl font-semibold" style={{ color: "var(--accent-crimson)" }}>
          Order placed!
        </h2>
        <p className="mt-2 text-sm">
          Order ID: {order.orderId}. Total charged: ${order.total.toFixed(2)}.
        </p>
        <Link href="/catalog" className="mt-4 inline-block underline text-sm">
          Continue shopping
        </Link>
      </div>
    );
  }

  const total = items.reduce((sum, item) => sum + item.price * item.quantity, 0);

  return (
    <div>
      <ul className="flex flex-col gap-2 text-sm">
        {items.map((item, idx) => (
          <li key={`${item.catalogItemId}-${idx}`} className="flex justify-between">
            <div>
              <span>
                {item.name} &times; {item.quantity}
              </span>
              <CartLineBadge item={item} />
            </div>
            <span>${(item.price * item.quantity).toFixed(2)}</span>
          </li>
        ))}
      </ul>
      <p className="mt-4 font-semibold">Total: ${total.toFixed(2)}</p>

      <button
        onClick={handleConfirmPayment}
        disabled={confirmState === "confirming"}
        className="mt-6 rounded bg-foreground text-background px-4 py-2 font-medium disabled:opacity-50"
      >
        {confirmState === "confirming" ? "Confirming..." : "Confirm Payment"}
      </button>
      {confirmState === "error" && refusal !== null && (
        <p className="mt-3 text-sm">
          {refusal.message}{" "}
          <Link href={refusal.redirectTo} className="underline">
            Go to the Vault
          </Link>
        </p>
      )}
      {confirmState === "error" && refusal === null && (
        <p className="mt-3 text-sm" style={{ color: "var(--accent-crimson)" }}>
          Payment confirmation failed. Please try again.
        </p>
      )}
    </div>
  );
}
