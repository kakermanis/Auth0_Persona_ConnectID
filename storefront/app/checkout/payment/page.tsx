import Link from "next/link";
import { PaymentView } from "./PaymentView";

/**
 * storefront/app/checkout/payment/page.tsx
 *
 * Mock payment page — the middle step in the cart -> payment -> order
 * flow decided in docs/implementation/slice1_5-notes.md (Decision 2). The cart page
 * navigates here instead of calling checkout directly; this page's
 * "Confirm Payment" button is the only trigger for POST
 * /api/checkout/confirm (see PaymentView.tsx and that route's header
 * comment for the CIBA-seam rationale).
 */
export default function PaymentPage() {
  return (
    <main className="mx-auto max-w-2xl p-8">
      <Link href="/cart" className="text-sm underline">
        &larr; Back to cart
      </Link>
      <h1 className="text-3xl font-semibold mt-4 mb-2">Confirm Payment</h1>
      <p className="text-sm text-[var(--text-secondary)] mb-6">
        This is a mock payment step — no real card details are collected.
      </p>
      <PaymentView />
    </main>
  );
}
