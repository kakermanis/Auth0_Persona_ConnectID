/**
 * storefront/app/vault/page.tsx
 *
 * Tier 2 Collector's Vault (18+), gated like /community: the guard
 * (lib/auth/session.ts#resolveVerification("18plus")) reads the Vault
 * audience token's osa/claims for the level in VAULT_MIN_LEVEL config.
 * Missing or invalid VAULT_MIN_LEVEL fails closed (unavailable page).
 * Rendering is shared with /community: components/GatedAreaPage.tsx.
 *
 * The interstitial intro is compliance-drafted Part 9 (s 108) wording;
 * see the comment above introText.
 */
import { renderGatedArea, type GatedAreaCopy } from "@/components/GatedAreaPage";

const COPY: GatedAreaCopy = {
  areaName: "Collector's Vault",
  minAge: 18,
  contentText:
    "You now have access to the Vault. Vault content is coming in a future update.",
  interstitialHeading: "Age check needed for the Collector's Vault",
  // Compliance-drafted wording (osa-compliance-specialist), awaiting the
  // product owner's legal review. The "must be behind an age check" claim
  // rests on the Act summary section 3.2 (Part 9, s 108).
  introText:
    "The Collector's Vault contains material that Australian online safety law treats as restricted to adults (material that is, or is likely to be, rated R18+ or similar). Under Part 9 of the Online Safety Act 2021, access to this kind of material must be behind an age check, so that people under 18 cannot get in. That is why we ask. To enter, we need to check that you are 18 or older. You do not have to: you can decline and keep browsing the rest of the store.",
};

export default async function VaultPage() {
  return renderGatedArea("18plus", COPY);
}
