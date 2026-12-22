/**
 * storefront/app/community/page.tsx
 *
 * Slice 2a-ii route gate for the Tier 1 Community Fan Lounge (16+, Online
 * Safety Act Part 4A), per docs/implementation/slice2a-design-note.md Decision 2 and
 * criteria B and G, and docs/solutionArchitecture.md Principles 6, 8, 9.
 *
 * The website only DECIDES from token claims; the step-up itself (Persona
 * redirect, validation, app_metadata write, claim minting) is orchestrated
 * entirely by the Auth0 Post-Login Action. The guard
 * (lib/auth/session.ts#resolveVerification) lazily obtains the Community
 * audience access token and checks aud + scope + osa/claims['16plus_estimated'].
 *
 * Presentations (lib/auth/gatedPage.ts#selectGatedPage):
 *   - content: verified -> the mock feed (docs/implementation/slice2b-design-note.md);
 *     posts are read only inside the verified branch.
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
import { renderGatedArea } from "@/components/GatedAreaPage";
import { COMMUNITY_COPY as COPY } from "@/app/community/communityCopy";
import { listPosts } from "@/lib/community/posts";
import { PostTile } from "@/components/community/PostTile";
import { DemoStatement } from "@/components/community/DemoStatement";

/** The feed. Posts are read ONLY here, after the guard says verified. */
function renderFeed() {
  const posts = listPosts();
  console.log(`[debug] community feed: posts=${posts.length}`);
  return (
    <main className="mx-auto max-w-2xl space-y-4 p-4 sm:p-8">
      <h1 className="text-3xl font-semibold">{COPY.areaName}</h1>
      <DemoStatement />
      <div className="space-y-4">
        {posts.map((post) => (
          <PostTile key={post.id} post={post} />
        ))}
      </div>
    </main>
  );
}

export default async function CommunityPage() {
  return renderGatedArea("16plus", COPY, renderFeed);
}
