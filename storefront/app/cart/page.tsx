import Link from "next/link";
import { CartView } from "./CartView";

export default function CartPage() {
  return (
    <main className="mx-auto max-w-2xl p-8">
      <Link href="/catalog" className="text-sm underline">
        &larr; Back to catalog
      </Link>
      <h1 className="text-3xl font-semibold mt-4 mb-6">Your Cart</h1>
      <CartView />
    </main>
  );
}
