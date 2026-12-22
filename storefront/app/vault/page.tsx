/**
 * storefront/app/vault/page.tsx
 *
 * Tier 2 Collector's Vault catalogue (18+), gated like /community: the guard
 * (lib/auth/session.ts#resolveVerification("18plus")) reads the Vault
 * audience token's osa/claims for the level in VAULT_MIN_LEVEL config.
 * Missing or invalid VAULT_MIN_LEVEL fails closed (unavailable page).
 *
 * Vault data is read ONLY inside the verified branch of renderGatedArea
 * (docs/implementation/slice3b-design-note.md Decision 3). Cards are the shared
 * components/ProductCard.tsx with base path /vault. Interstitial copy and
 * the once-per-page demo notice live in ./vaultCopy.ts.
 */
import { renderGatedArea } from "@/components/GatedAreaPage";
import { ProductCard } from "@/components/ProductCard";
import { listVaultItems, vaultItemsUnfiltered } from "@/lib/store/catalog";
import { buildVerificationContext } from "@/lib/auth/verificationContext";
import { VAULT_COPY, VAULT_DEMO_NOTICE } from "@/app/vault/vaultCopy";

async function renderVault() {
  // The context is built from the guard for the Vault threshold; the items
  // are then listed through the same label gate as everywhere else.
  const context = await buildVerificationContext(vaultItemsUnfiltered());
  const items = listVaultItems(context);
  console.log(`[debug] vault grid: items=${items.length}`);
  return (
    <main className="mx-auto max-w-5xl p-8">
      <header className="mb-8">
        <h1 className="text-3xl font-semibold">{VAULT_COPY.areaName}</h1>
        <p className="mt-2 text-sm" style={{ color: "var(--text-secondary)" }}>
          {VAULT_DEMO_NOTICE}
        </p>
      </header>
      {items.length === 0 ? (
        <p>No items available.</p>
      ) : (
        <ul className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-6">
          {items.map((item) => (
            <ProductCard key={item.id} item={item} basePath="/vault" />
          ))}
        </ul>
      )}
    </main>
  );
}

export default async function VaultPage() {
  return renderGatedArea("18plus", VAULT_COPY, renderVault);
}
