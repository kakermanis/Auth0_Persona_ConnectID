/**
 * storefront/app/vault/page.tsx
 *
 * Tier 2 Collector's Vault (18+), gated like /community: the guard
 * (lib/auth/session.ts#resolveVerification("18plus")) reads the Vault
 * audience token's osa/claims for the level in VAULT_MIN_LEVEL config.
 * Missing or invalid VAULT_MIN_LEVEL fails closed (unavailable page).
 * Rendering is shared with /community: components/GatedAreaPage.tsx.
 *
 * COPY NEEDS REVIEW: the interstitial intro below is neutral placeholder
 * text, not statutory wording. osa-compliance-specialist to supply the
 * Part 9 (s 108) wording.
 */
import { renderGatedArea, type GatedAreaCopy } from "@/components/GatedAreaPage";

const COPY: GatedAreaCopy = {
  areaName: "Collector's Vault",
  minAge: 18,
  contentText:
    "You now have access to the Vault. Vault content is coming in a future update.",
  interstitialHeading: "Age check needed for the Collector's Vault",
  introText:
    "The Collector's Vault contains material that is restricted to adults under Australian online safety rules. To enter, we need to check that you are 18 or older. You do not have to: you can decline and keep browsing the rest of the store.",
};

export default async function VaultPage() {
  return renderGatedArea("18plus", COPY);
}
