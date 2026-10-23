/**
 * storefront/app/vault/[id]/page.tsx
 *
 * Vault product detail. Rendered through renderGatedArea, so the guard stays
 * the only decider: the item is loaded, and an unknown id reaches notFound(),
 * ONLY for a verified caller. An unverified caller (even for an unknown id)
 * gets the interstitial and cannot tell a missing item from a present one.
 * A store id is not a Vault item and is a 404 here too.
 */
import { notFound } from "next/navigation";
import { renderGatedArea } from "@/components/GatedAreaPage";
import { ProductDetail } from "@/components/ProductDetail";
import { getCatalogItem, findItemsForContext } from "@/lib/store/catalog";
import { buildVerificationContext } from "@/lib/auth/verificationContext";
import { VAULT_COPY } from "@/app/vault/vaultCopy";

export default async function VaultItemPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return renderGatedArea("18plus", VAULT_COPY, async () => {
    // The context is built from the guard for whatever threshold this id needs.
    const context = await buildVerificationContext(findItemsForContext([id]));
    const item = getCatalogItem(id, context);
    if (item === undefined || !item.id.startsWith("vault-")) {
      console.log("[debug] vault item: not found");
      notFound();
    }
    console.log("[debug] vault item: found");
    return <ProductDetail item={item} basePath="/vault" backLabel="Back to the Vault" />;
  });
}
