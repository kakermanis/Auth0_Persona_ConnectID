/**
 * storefront/app/community/page.tsx
 *
 * Slice 2a-ii route gate for the Tier 1 Community Fan Lounge (16+, Online
 * Safety Act Part 4A), per docs/slice2a-design-note.md Decision 2 and
 * criteria B and G, and docs/solutionArchitecture.md Principles 6, 8, 9.
 *
 * The website only DECIDES from token claims; the step-up itself (Persona
 * redirect, validation, app_metadata write, claim minting) is orchestrated
 * entirely by the Auth0 Post-Login Action. The guard
 * (lib/auth/session.ts#resolveVerification) lazily obtains the Community
 * audience access token and checks aud + scope + osa/claims['16plus_estimated'].
 *
 * Presentations (lib/auth/gatedPage.ts#selectGatedPage):
 *   - content: verified -> generic "you now have access" page. No
 *     social-feed UI (Slice 2b).
 *   - interstitial (page (i)): unauthenticated or level not held -> plain-
 *     language Online Safety Act explanation and per-method disclosure.
 *     No auto-redirect: the only route to Auth0/Persona is the user's click
 *     on "Agree and proceed", which goes to the SDK's /auth/login with the
 *     gated scope, audience and returnTo (Principle 6). An equal-weight "Go
 *     back to the storefront" link sits beside it.
 *   - retry (page (iii)): a recorded non-success hint -> the neutral "we
 *     couldn't complete the check, you can try again" message above the
 *     same page (i) interstitial. The hint is routing only, never shown or
 *     treated as verification.
 *   - unavailable: guard configuration error; fails closed, no way forward.
 *
 * Page (ii) (/age-check-not-confirmed) is deliberately NOT built until a
 * failing run has been observed (Open Question 6); page (iii) serves every
 * non-success outcome. Plain login and all other pages stay ungated.
 *
 * Rendering is shared with /vault: components/GatedAreaPage.tsx.
 */
import { renderGatedArea, type GatedAreaCopy } from "@/components/GatedAreaPage";

const COPY: GatedAreaCopy = {
  areaName: "Community Lounge",
  minAge: 16,
  contentText:
    "You now have access to the community. Lounge content is coming in a future update.",
  interstitialHeading: "Age check needed for the Community Lounge",
  introText:
    "Under Australia's Online Safety Act 2021 (Part 4A), social media services like the Community Lounge must take reasonable steps to stop people under 16 from having an account. To join, we need to check that you are 16 or older. You do not have to: you can decline and keep browsing the rest of the store.",
};

export default async function CommunityPage() {
  return renderGatedArea("16plus", COPY);
}
