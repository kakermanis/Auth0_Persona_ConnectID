/**
 * Product detail page — server component, no login required to view.
 * "Add to cart" is a client-side form that posts to /api/cart (or the
 * anonymous localStorage cart); rendering is shared with the Vault:
 * components/ProductDetail.tsx.
 */

import { notFound } from "next/navigation";
import { getCatalogItem } from "@/lib/store/catalog";
import { buildVerificationContext } from "@/lib/auth/verificationContext";
import { ProductDetail } from "@/components/ProductDetail";

export default async function CatalogItemPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const assurance = await buildVerificationContext();
  const item = getCatalogItem(id, assurance);

  // Vault items are not part of the store: /catalog/<vault id> is a 404
  // even for a verified 18+ caller (they live at /vault/<id>).
  if (!item || item.id.startsWith("vault-")) {
    notFound();
  }

  return <ProductDetail item={item} basePath="/catalog" backLabel="Back to catalog" />;
}
