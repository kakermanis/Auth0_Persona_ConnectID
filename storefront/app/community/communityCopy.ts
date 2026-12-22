/**
 * storefront/app/community/communityCopy.ts
 *
 * The one home for the Community Lounge interstitial copy, shared by the
 * feed page and the post page (docs/implementation/slice2b-design-note.md Decision 1).
 */
import type { GatedAreaCopy } from "@/components/GatedAreaPage";

export const COMMUNITY_COPY: GatedAreaCopy = {
  areaName: "Community Lounge",
  minAge: 16,
  interstitialHeading: "Age check needed for the Community Lounge",
  introText:
    "Australia's Online Safety Act 2021 (Part 4A) requires age-restricted social media platforms to take reasonable steps to stop people under 16 from having an account. The Community Lounge is a demonstration of the age check such a platform would use. To join, we need to check that you are 16 or older. You do not have to: you can decline and keep browsing the rest of the store.",
};
