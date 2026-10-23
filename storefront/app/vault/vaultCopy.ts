/**
 * storefront/app/vault/vaultCopy.ts
 *
 * The one home for the Collector's Vault interstitial copy and the demo
 * notice, shared by the grid page and the detail page
 * (docs/slice3b-design-note.md Decisions 2 and 3).
 */
import type { GatedAreaCopy } from "@/components/GatedAreaPage";

export const VAULT_COPY: GatedAreaCopy = {
  areaName: "Collector's Vault",
  minAge: 18,
  interstitialHeading: "Age check needed for the Collector's Vault",
  introText:
    "The Collector's Vault sells products that are rated, or likely to be rated, R18+ under the Australian Classification scheme, for example for strong violence, horror or mature themes. This is Class 2 material under Part 9 of the Online Safety Act 2021, and access is restricted to adults.",
};

/** Shown once on the Vault page, not on each card. */
export const VAULT_DEMO_NOTICE = "Titles here are invented for this demonstration and are not officially classified.";
