# Build Plan

**Owner:** `project-owner`. **Scope:** slice sequencing, status, agent involvement, Definition of Done. For design rationale and resolved decisions, see the linked slice design note(s) and `docs/solutionArchitecture.md`.

This is the living source of truth for slice sequencing and status. See [`docs/multiAgentDesign.md`](multiAgentDesign.md) for the agent team's design rationale — that document should not need to change as slices progress; this one will.

## Known Issues / Deferred Items

Issues and gaps encountered during implementation, intentionally deferred or not yet investigated. Each entry notes the slice it surfaced in and its status.

- **Dark-theme-only hydration mismatch warnings on the home page** (Slice 1.5)
  - *Symptom:* React hydration mismatch warnings/errors appear in the console when the user switches to Dark theme — they do NOT appear in Light theme.
  - *Root cause (hypothesis):* The home page has a theme-aware `LogoSwapper` component that conditionally renders different images (`logo-dark.jpeg` vs. `logo-light.jpeg`) based on the theme. The mismatch occurs because: (1) `layout.tsx` hardcodes `data-theme="light"` on the server-rendered `<html>` element as the default; (2) an inline `THEME_INIT_SCRIPT` runs synchronously in `<head>` before hydration, reading localStorage and updating the `data-theme` attribute if the user has saved "dark"; (3) this pre-hydration DOM mutation causes React to detect a mismatch: the server rendered Light theme + `logo-light.jpeg`, but the DOM now reads as Dark theme, so React expects `logo-dark.jpeg` to be hydrated; (4) Light theme avoids this because the server default (light) matches the most common no-override case, so there's no pre-hydration DOM mutation for that path.
  - *Status:* Accepted as a known, documented gap. The hydration works correctly functionally (the right theme and image are shown); the warnings are cosmetic and only appear during dark-theme transitions. A full fix would require either server-side theme detection on page load, or using `suppressHydrationWarning` on affected components — deferred to a future refinement slice. Human has confirmed this is acceptable for now.

- **Catalog hot-reload endpoint not picking up image filename changes** (Slice 1.5)
  - *Symptom:* `POST /api/catalog/reload` endpoint (documented in `storefront/app/api/catalog/reload/route.ts`) does not work as expected. When catalog image filenames are updated, a curl call to `http://localhost:3000/api/catalog/reload` does not reflect the changes; manual dev server restart is required instead.
  - *Status:* Not yet investigated. Deferred for later debugging and fix.

## Slice 1 — Tier 0: Public Storefront

**Goal:** Browse the online store and view age-appropriate (all-ages) catalog material with no login required. Checkout and completing a mock purchase requires a logged-in user (plain identity, not age verification). No age-verification complexity belongs in this slice; that starts in Slice 2.

**Status:** Done — Slice 1a (design) and Slice 1b (implementation) are both complete; all Definition of Done items met.

### Slice 1a — Reusable design conversation (before implementation)

**Status:** Done. See `docs/slice1a-design-note.md` (Decisions + Solution Architect Review) and `docs/solutionArchitecture.md` (durable cross-slice principles extracted from this conversation).

Catalog data, checkout, and login are each going to be driven a second time later — by `mcp-server-engineer` in Slice 3c — so their shape needed to be agreed before `storefront-engineer` builds them, not retrofitted afterward.

**Participants:** `solution-architect` (facilitates, reviews, final call), `mcp-server-engineer`, `storefront-engineer`, `auth0-specialist` held the initial design conversation; `osa-compliance-specialist` was subsequently consulted to sign off on the statutory soundness of one conclusion.

**Topics covered:** shared catalog data shape (web + MCP), shared vs. separate checkout paths, cross-channel login/identity consistency, cart/order ownership model, and the verification-claims hierarchy. All resolved — see `docs/slice1a-design-note.md` for the answers and reasoning.

**Output:** `docs/slice1a-design-note.md`, signed off by `solution-architect` and the human reviewer as genuinely reusable. Durable principles have been promoted into `docs/solutionArchitecture.md`, which `solution-architect` keeps current as later slices add real components.

### Slice 1b — Implementation

**Status:** Done. All Definition of Done items below are met and independently verified — see `docs/slice1b-test-plan.md` (testing sign-off) and `docs/slice1b-catalog-content-note.md` (content sign-off).

**Goal:** Same as Slice 1 above.

**Agents involved:**
- `project-owner` — sequences this slice, defines Definition of Done
- `pokemon-anime-content-specialist` — supplies/approves catalog content and confirms it's genuinely all-ages
- `auth0-specialist` — configures basic Auth0 login/sign-up per the Slice 1a design note; no age-verification, ACR/AMR, or Persona/ConnectID involvement at this stage
- `storefront-engineer` — builds the catalog browse UI, product pages, login/sign-up entry point, and mock checkout flow, per the Slice 1a design note's module shape (see `docs/slice1a-design-note.md`)
- `testing-strategist` — defines the TDD plan for catalog browsing, login/sign-up, cart, and checkout before implementation
- `deployment-manager` — stands up the environment needed to demo this slice, including base Auth0 tenant setup

**Not involved in this slice:** `oauth-oidc-jwt-specialist`, `persona-specialist`, `connectid-specialist` — no age-verification/step-up surface until Slice 2. `mcp-server-engineer` does not build tools yet (Slice 3c) but already shaped the reusable design in Slice 1a. `osa-compliance-specialist` does not review Slice 1b — its one required sign-off happened during Slice 1a's review and is recorded there.

**Definition of Done:**
- [x] Slice 1a's design note exists and is signed off by `solution-architect` — see `docs/slice1a-design-note.md`
- [x] Catalog browsing works with no login required (Tier 0-only)
- [x] A catalog-reload endpoint exists so content edits are visible without a server restart
- [x] A user can create an account and log in via Auth0 before checkout, with a consistent `userId` across connections — verified end-to-end via real Universal Login round-trip
- [x] A user can add items to a persistent, per-user cart and check out; mock checkout completes end-to-end for an authenticated user
- [x] Content is confirmed all-ages appropriate by the Content Specialist, with Tier 0 status explicitly authored per the agreed convention — see `docs/slice1b-catalog-content-note.md`
- [x] Testing Strategist's test plan is satisfied, including the documented idempotency-gap test case — see `docs/slice1b-test-plan.md`'s gating verdict (47/47 tests passing, independently re-verified)

## Slice 1.5 — Tier 0 Visual & UX Polish

**Goal:** Apply UI/visual/styling polish on top of Slice 1's working storefront functionality — header navigation and icons, catalog/detail imagery, post-add-to-cart flow, cart thumbnails, a mock payment page with a seam for future CIBA integration, site-wide light/dark theming, and branding/footer imagery. No new functional scope — Slice 1's Definition of Done already covers browsing, login, cart, and checkout mechanics.

**Status:** Done — all Definition of Done items met. See Known Issues / Deferred Items for one documented gap.

This slice is intentionally lightweight, per explicit human direction: Slice 1a's full design-conversation-and-review process was too much overhead for work of this size, so most items here go straight to `storefront-engineer` without a dedicated design sub-slice. Two items have real design implications and need a quick `solution-architect` sanity check before `storefront-engineer` proceeds unilaterally — see below. This does not warrant a 1.5a/1.5b split; it's a single flagged pre-check within one slice.

**Needs solution-architect input before implementation proceeds:**
- Adding an image URL field to `storefront/lib/store/data/catalog.json`'s schema — this is a data-shape change to a shared file `storefront-engineer` and `pokemon-anime-content-specialist` previously agreed on in Slice 1a; `solution-architect` should bless the change quickly rather than have it reshaped silently.
- The mock payment page's structure, specifically the seam it needs to leave for a future CIBA (Client-Initiated Backchannel Authentication) call — where post-add-to-cart/checkout state lives and what shape the mock page anticipates. A quick sanity check, not a full design note.

**Agents involved:**
- `project-owner` — sequences this slice, defines Definition of Done
- `solution-architect` — quick sign-off on the two items above before implementation begins
- `storefront-engineer` — all UI/routing/component work: header nav links and icons, catalog card and detail-page imagery, post-add-to-cart button swap, cart thumbnails, mock payment page, theme toggle and light/dark theming, logo and footer branding
- `pokemon-anime-content-specialist` — supplies/approves image assets mapped to catalog items, works with `storefront-engineer` on the resulting catalog.json schema
- `deployment-manager` — only if serving images from the Node app server has deployment-relevant implications; expected minimal for local dev

**Not involved in this slice:** `auth0-specialist` — Auth0 Universal Login branding/icons have already been handled directly by the human, not agent work. `oauth-oidc-jwt-specialist`, `persona-specialist`, `connectid-specialist`, `osa-compliance-specialist`, `mcp-server-engineer`, `testing-strategist` — no protocol, statutory, or MCP surface changes in this slice.

**Definition of Done:**
- [x] `solution-architect` has signed off on the catalog.json image-field schema and the mock-payment/CIBA seam shape before implementation begins
- [x] Catalog/main page header bar shows text links to Shop, Community, and Vault
- [x] Cart and Login are icons, not words
- [x] Catalog cards show an Add to Cart button and a product image
- [x] Item detail pages display the item's image
- [x] After adding to cart on the item detail page, Add to Cart is replaced with Resume Shopping and Check Out options
- [x] Cart page shows a thumbnail image per product
- [x] Checkout includes a mock payment page with a placeholder seam for a future CIBA call
- [x] Site-wide light/dark theming is applied, with a theme-toggle icon in the header between the Cart and Account/Login icons
- [x] Logo and footer branding assets are in place in the header and page footer

## Slice 2 — Tier 1: Community Fan Lounge

**Goal:** Two steps — first, gate a single Lounge route behind 16+ verification; then build out the mock community board/groups/posting experience behind that gate.

**Status:** In progress — design conversation starting.

### Slice 2a-i — Design conversation (before implementation)

**Status:** In progress.

Slice 2a introduces real age-verification for the first time (ACR/AMR/scope contract, Persona/ConnectID integration). The compliance and protocol shape must be agreed before `storefront-engineer`, `testing-strategist`, and `deployment-manager` proceed to implementation, not retrofitted afterward.

**Participants:** `solution-architect` (facilitates, reviews, final call), `oauth-oidc-jwt-specialist` (defines ACR/AMR/scope contract), `auth0-specialist` (implements per the design), `osa-compliance-specialist` (states s 63C/63D/63DB acceptance criteria), `persona-specialist` (hosted-UI options for 16+ verification), `connectid-specialist` (hosted-UI options for 16+ verification, s 63DB non-government-alternative compliance).

**Topics to be covered:** ACR/AMR/scope contract for 16+ verification; step-up flow shape and token refresh; Persona and ConnectID integration trade-offs and selection criteria; Post-Login Action implementation; s 63C/63D/63DB statutory compliance bridge; route guard implementation strategy.

**Output:** `docs/slice2a-design-note.md`, signed off by `solution-architect` and the human reviewer. Must include final compliance sign-off from `osa-compliance-specialist`.

### Slice 2a-ii — Implementation (route gate only)

**Status:** Blocked until `docs/slice2a-design-note.md` exists and is reviewed.

**Agents involved:**
- `project-owner` — sequences this sub-slice (unblocked once design note exists)
- `auth0-specialist` — builds the Post-Login Action redirect and back-channel check, per design note
- `persona-specialist` + `connectid-specialist` — deliver hosted-UI per design note decisions
- `storefront-engineer` — implements the `/lounge` route guard and middleware check
- `testing-strategist` — test plan for the step-up flow
- `deployment-manager` — updates environment config for Auth0 tenant + Persona/ConnectID secrets

**Definition of Done (2a-ii):**
- Unauthenticated/unverified user hitting `/lounge` is redirected to step-up verification
- Verified user reaches `/lounge` with correct scopes on their token
- `solution-architect` + `osa-compliance-specialist` jointly sign off compliance (design note review stage)

### Slice 2b — Community content

**Status:** Not started (blocked until Slice 2a-ii implementation is complete).

**Agents involved:**
- `pokemon-anime-content-specialist` — supplies mock community content, confirms it's appropriately Tier 1
- `storefront-engineer` — builds the board/groups/posting UI and API routes behind the existing gate (from Slice 2a-ii)
- `testing-strategist` — test plan for community feature behavior
- `project-owner` — sequences and confirms Definition of Done

**Definition of Done (2b):**
- Community board, groups, and posting work for verified Tier 1 users
- Content confirmed appropriately tiered by the Content Specialist

## Slice 3 — Tier 2: Collector's Vault

**Goal:** Same two-step pattern as Slice 2, at the 18+ high-assurance level — first gate a single Vault route, then build out the R18+ mock content/experience. Also extend the token/scope contract to the MCP server so agentic tool calls enforce the same 18+ assurance.

**Status:** Not started (blocked on Slice 2)

### Slice 3a — Route gate only

**Agents involved:**
- `project-owner`, `oauth-oidc-jwt-specialist` (defines the 18+ ACR/AMR/scope contract), `solution-architect`, `osa-compliance-specialist` (s 107/108 acceptance criteria), `auth0-specialist`, `persona-specialist`, `connectid-specialist` (high-assurance verification methods only), `storefront-engineer`, `testing-strategist`, `deployment-manager`

**Definition of Done (3a):**
- Unverified user hitting `/vault` is redirected to high-assurance step-up
- Verified user reaches `/vault` with `access:collectors_vault` scope
- `solution-architect` + `osa-compliance-specialist` sign off

### Slice 3b — Vault content

**Agents involved:**
- `pokemon-anime-content-specialist` — supplies/approves R18+ mock content, confirms correct Class 2 tiering
- `storefront-engineer` — builds Vault content UI/routes
- `testing-strategist`, `project-owner`

### Slice 3c — MCP server enforcement

**Agents involved:**
- `mcp-server-engineer` — implements the MCP tools per the PRD's MCP Tool Access Control Matrix, reusing the token/scope contract already established in Slices 2–3
- `oauth-oidc-jwt-specialist` — confirms the MCP server's OAuth 2.1 step-up challenge responses are spec-correct
- `solution-architect` + `osa-compliance-specialist` — sign off that agentic access enforces the same statutory gates as the web routes

**Definition of Done (3c):**
- MCP tool calls without sufficient scope/ACR receive a correct OAuth 2.1 step-up challenge
- Tool access matrix matches the PRD exactly
- Storefront API resource-server/audience registered in Auth0; bearer-token validation added to route handlers requiring storefront-only capability (cart/checkout). See `docs/solutionArchitecture.md` Principle 8 for rationale — this is a small, localized addition deferred because no MCP tool needs it earlier than this slice.

## Notes for the Project Owner

- Update each slice's **Status** field as work progresses: `Not started` → `In progress` → `Blocked: <reason>` → `Done`.
- Do not start a slice's route-gate sub-slice (`2a`, `3a`) until the previous slice's Definition of Done is met — this plan is intentionally sequential, not parallel, since each tier's compliance sign-off depends on the previous tier existing.
- Content sub-slices (`2b`, `3b`) and the MCP sub-slice (`3c`) may run in parallel with each other once their respective route gate is done, since they don't share implementation surface.
