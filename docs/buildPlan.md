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

- **PRD still references `/statutory-restriction`** (Slice 2a-ii)
  - *Status:* Superseded (page deleted); noted in `docs/solutionArchitecture.md`, PRD intentionally not edited.

- **`VAULT_MIN_LEVEL` is held in two places** (Slice 2a-ii)
  - *Status:* The website and the Action each hold a copy; they must match. Tracked until a single source exists.

- **Missing `PERSONA_API_KEY` still triggers a Persona call with `Bearer undefined`** (Slice 2a-ii)
  - *Status:* Fails closed. Fix is to refuse before fetching; separate commit with its own test.

- **`/continue` does not remove a requested foreign gated scope** (Slice 2a-ii)
  - *Status:* Low risk. Fix in a separate commit.

- **Readability pass on `age-verification.js`** (Slice 2a-ii)
  - *Status:* After the user's manual testing: expand dense one-line `if`/`try` bodies, no behaviour change, golden suite must stay green.

- **Golden fixture size** (Slice 2a-ii)
  - *Status:* About 896KB with roughly 130 distinct outcomes among 1027 cases; optional prune.

- **Real apply of `auth0Tenant/` through the Deploy CLI is not yet verified** (Slice 2a-ii)
  - *Status:* `auth0Tenant/` is a deployable Deploy CLI directory-format config (keywords in the gitignored `auth0Tenant/.config.json`, see `auth0Tenant/example.config.json`; `AUTH0_ALLOW_DELETE=false`); `a0deploy import --dry-run` passes. A real apply has not been run.

- **No linter installed** (Slice 2a-ii)
  - *Status:* The registry lacks eslint; the Action's lint gate reports SKIPPED, which is not a pass.

## Slice 1 — Tier 0: Public Storefront

**Goal:** Browse the online store and view age-appropriate (all-ages) catalog material with no login required. Checkout and completing a mock purchase requires a logged-in user (plain identity, not age verification). No age-verification complexity belongs in this slice; that starts in Slice 2.

**Status:** Done — Slice 1a (design) and Slice 1b (implementation) are both complete; all Definition of Done items met.

### Slice 1a — Reusable design conversation (before implementation)

**Status:** Done. See `docs/implementation/slice1a-design-note.md` (Decisions + Solution Architect Review) and `docs/solutionArchitecture.md` (durable cross-slice principles extracted from this conversation).

Catalog data, checkout, and login are each going to be driven a second time later — by `mcp-server-engineer` in Slice 3c — so their shape needed to be agreed before `storefront-engineer` builds them, not retrofitted afterward.

**Participants:** `solution-architect` (facilitates, reviews, final call), `mcp-server-engineer`, `storefront-engineer`, `auth0-specialist` held the initial design conversation; `osa-compliance-specialist` was subsequently consulted to sign off on the statutory soundness of one conclusion.

**Topics covered:** shared catalog data shape (web + MCP), shared vs. separate checkout paths, cross-channel login/identity consistency, cart/order ownership model, and the verification-claims hierarchy. All resolved — see `docs/implementation/slice1a-design-note.md` for the answers and reasoning.

**Output:** `docs/implementation/slice1a-design-note.md`, signed off by `solution-architect` and the human reviewer as genuinely reusable. Durable principles have been promoted into `docs/solutionArchitecture.md`, which `solution-architect` keeps current as later slices add real components.

### Slice 1b — Implementation

**Status:** Done. All Definition of Done items below are met and independently verified — see `docs/implementation/slice1b-test-plan.md` (testing sign-off) and `docs/implementation/slice1b-catalog-content-note.md` (content sign-off).

**Goal:** Same as Slice 1 above.

**Agents involved:**
- `project-owner` — sequences this slice, defines Definition of Done
- `pokemon-anime-content-specialist` — supplies/approves catalog content and confirms it's genuinely all-ages
- `auth0-specialist` — configures basic Auth0 login/sign-up per the Slice 1a design note; no age-verification, ACR/AMR, or Persona/ConnectID involvement at this stage
- `storefront-engineer` — builds the catalog browse UI, product pages, login/sign-up entry point, and mock checkout flow, per the Slice 1a design note's module shape (see `docs/implementation/slice1a-design-note.md`)
- `testing-strategist` — defines the TDD plan for catalog browsing, login/sign-up, cart, and checkout before implementation
- `deployment-manager` — stands up the environment needed to demo this slice, including base Auth0 tenant setup

**Not involved in this slice:** `oauth-oidc-jwt-specialist`, `persona-specialist`, `connectid-specialist` — no age-verification/step-up surface until Slice 2. `mcp-server-engineer` does not build tools yet (Slice 3c) but already shaped the reusable design in Slice 1a. `osa-compliance-specialist` does not review Slice 1b — its one required sign-off happened during Slice 1a's review and is recorded there.

**Definition of Done:**
- [x] Slice 1a's design note exists and is signed off by `solution-architect` — see `docs/implementation/slice1a-design-note.md`
- [x] Catalog browsing works with no login required (Tier 0-only)
- [x] A catalog-reload endpoint exists so content edits are visible without a server restart
- [x] A user can create an account and log in via Auth0 before checkout, with a consistent `userId` across connections — verified end-to-end via real Universal Login round-trip
- [x] A user can add items to a persistent, per-user cart and check out; mock checkout completes end-to-end for an authenticated user
- [x] Content is confirmed all-ages appropriate by the Content Specialist, with Tier 0 status explicitly authored per the agreed convention — see `docs/implementation/slice1b-catalog-content-note.md`
- [x] Testing Strategist's test plan is satisfied, including the documented idempotency-gap test case — see `docs/implementation/slice1b-test-plan.md`'s gating verdict (47/47 tests passing, independently re-verified)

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

**Status:** In progress — 2a-i design signed (`solution-architect` for the technical shape; `osa-compliance-specialist` with the government-ID departure excluded, recorded as the user's knowing demo/PoC departure, 2026-10-14); 2a-ii built: the step-up flow, the `/community` gate and the Identity Inspector are browser-verified by the owner; the remaining open items (18+ selfie run, government ID, final sign-offs) are listed below. 2b is built and browser-verified by the owner.

**Scope note:** The implementation gates `/community` (generic verified page) and `/vault` (same guard, 18+ minimum from `VAULT_MIN_LEVEL`; commit 7f5db4c); the `/vault` content is Slice 3b. The social-feed mock UI is Slice 2b. All design detail and rationale (verification levels, token contract, step-up flow) live in [`docs/implementation/slice2a-design-note.md`](implementation/slice2a-design-note.md) and `docs/solutionArchitecture.md` (Principles 4, 8, 9); this plan does not restate them.

### Slice 2a-i — Design conversation (before implementation)

**Status:** Done at design level (2026-10-14). `solution-architect` has signed for the technical shape; `osa-compliance-specialist` has signed criteria A-G with the government-ID departure excluded (the user's knowing demo/PoC departure from s 63F(2)/(3), criterion F; not compliance-approved). The conditions each signature lists are open items tracked below, not blocked sign-offs. Implementation sign-off is separate once built.

**Participants:** `solution-architect` (facilitates, final call), `oauth-oidc-jwt-specialist`, `auth0-specialist`, `osa-compliance-specialist`, `persona-specialist`, `connectid-specialist`.

**Output:** `docs/implementation/slice2a-design-note.md`.

**Definition of Done (2a-i):**
- [x] `solution-architect` re-sign-off recorded in the design note (re-confirmed under the method-agnostic pass rule)
- [x] `osa-compliance-specialist` sign-off recorded against acceptance criteria A–G, government-ID departure excluded as the user's recorded departure (2026-10-14)
- [x] User decision and rulings are recorded in the design note (`VAULT_MIN_LEVEL = 18plus_estimated`, fail closed if missing or invalid; government ID offered)

### Pre-implementation gate

**Status:** Cleared for the first build (the Action, guard, pages); the first build accepts selfie and ConnectID evidence; the templates offer government ID, but a completed government-ID check yields no level until the `id_age_comparison` configuration and a failing under-age run are observed (design note, Decision 3 and criterion G). The built-in Persona connector is already removed from the PostLogin trigger. Items are described in the design note's [Open Questions / Risks](implementation/slice2a-design-note.md#open-questions--risks); this list names them and does not restate them.

Both design sign-offs are given (see 2a-i above); `VAULT_MIN_LEVEL` is decided (`18plus_estimated`, fail closed). The following are open items, each listed once and referenced by the design note's headings:

**Gate items remaining before Done:**
1. **s 108 adequacy of selfie-only 18+ (Open Question 1):** accepted gap (`osa-compliance-specialist`, with the user); not a blocker.
2. **ConnectID accreditation** under the Digital ID Act 2024 (Open Question 3; open fact; `connectid-specialist`, with `osa-compliance-specialist`).
3. **Tenant tests** (Open Questions 5, 9, 10; `auth0-specialist`, user where dashboard access is needed): the list under the design note's Step-up flow decision ("Live-tenant verification items").
4. **Action rework** to the design note (`auth0-specialist`): done and verified.

**Post-build verification tasks (`persona-specialist` with the user; not blockers for the first Action build):** the design note's "Post-build verification tasks" and Open Questions 4, 6, 8; checklist in `docs/implementation/slice2a-persona-verification.md`:
- **Government-ID `id_age_comparison` configuration and failing run (Open Question 8):** configure the minimum age on the Persona `id_age_comparison` check (16 on the 16+ template, 18 on the 18+ template) and observe an under-age government-ID run FAIL; only then can government ID be accepted (rule: verification passed AND `id_age_comparison` passed; see the design note's Open Questions / Risks and `docs/solutionArchitecture.md` Principle 10). Post-build, not a blocker for the first build; until then a government-ID completion yields no level and the page (i) notice stays (criterion G).
- **18+ selfie and 18+ ConnectID inspections (Open Question 4):** must be done before `/vault` is wired (Slice 3).
- **Failing/under-age run (Open Question 6):** gates whether page (ii) is built.
- Recommended, non-blocking: Persona support query on how `connect_id_over_16`/`connect_id_over_18` is populated.

`scripts/persona-inspect/` holds the read-only Persona inspection tooling, owned by `persona-specialist` (tracked below). The `returnTo` end-to-end item in the design note's Open Questions is tested during implementation.

### Deferred / accepted gaps

Recorded in the design note, not repeated here: no expiry or re-verification, no withdrawal-of-consent mechanism, token signature verification not implemented, Persona-side data destruction assumed (Acceptance Criteria F); the government-ID departure (criterion F, last bullet; criterion G); s 108 adequacy of selfie-only 18+ (gate item 1); s 63DB(2) activation (Decision 4) as a standing requirement that selfie is always offered. Production remediation items are for a later slice.

### Slice 2a-ii — Implementation (`/community` route gate only, test-first)

**Status:** Built and owner-verified in the browser for the 16+ and 18+ step-up flow; open items remain (see below). The Action rework is done and verified, and the create-inquiry plus `auth0-verify` hand-off is confirmed working live end to end for the 16+ and 18+ ConnectID paths. Last recorded test runs: Action 1265 tests with 30 mutants killed (recorded at the Action rework); storefront 424 tests passing (`npm test`, 2026-12-22). The hand-off is described in [`docs/implementation/slice2a-design-note.md`](implementation/slice2a-design-note.md) (this plan does not restate it). What remains: the 18+ selfie run (owner), government ID (provisional), a real (non-dry-run) Deploy CLI apply, the `__session` cookie re-measure, and the owner's review of the Part 9 Vault wording. Both implementation re-signs, tenant steps and the live-tenant checklist remain open; final Done is held by the remaining gate items above.

**Remaining work, in order:**
1. **Docs updated to the redesigned hand-off — DONE:** design note (Decisions 1-8 final), `docs/solutionArchitecture.md`, `docs/implementation/slice2a-auth0-dashboard-setup.md`, Persona docs, `docs/implementation/slice2a-ii-test-plan.md` and this plan.
2. **Action implementation, test-first (`auth0-specialist` with `testing-strategist`) — DONE:** create-inquiry, transaction metadata, `canRedirect` guard, `auth0-verify` redirect, metadata-only `/continue` read, golden fixture and mutation gate (commit 3385100 and earlier).
3. **Live end-to-end confirmation of Persona's `auth0-verify` endpoint (`persona-specialist`, user) — DONE for the 16+ and 18+ ConnectID paths** (endpoint host `withpersona.com/integrations/auth0-verify`). Not yet observed: custom-domain handling and sandbox versus production behaviour.
4. **Storefront follow-ups (`storefront-engineer`):** Token persistence is DONE: the refresh is persisted via `proxy.ts` on gated paths only, calling `getAccessToken(request, res, {audience, scope})`, with the page guard remaining the sole decider ([design note, Decision 2](implementation/slice2a-design-note.md)); the `__session` cookie size re-measure is pending.
   - **Session cookie size (`auth0-specialist`; `solution-architect` for any claim-contract change):** baseline measured at 9,217 bytes across three chunks; the owner decided no trim for now. The access token is slimmed to `osa/claims` and `osa/last_attempt`; a display-only `osa/record` ID-token claim (six keys, cap 8) is set by the Action and kept in `session.user` by the `beforeSessionSaved` hook (`lib/auth0.ts` over `lib/auth/osaRecord.ts`); browser visibility via `/auth/profile` is owner-accepted. Re-measure of `__session` size is pending.
   - **Identity Inspector (`storefront-engineer`) — DONE, confirmed working by the owner (2026-10-23):** `GET /api/identity` returns identity, verifications and tokens (session-gated, cached-only); one Verification Records section read from the session claim; Claims and Verification Records collapsible and open by default; Token details and Decoded Tokens collapsed; Decoded Tokens (separate click-to-reveal `GET /api/identity/tokens`) is payload-only. Crash hardening is in (client boundary `lib/auth/identityClient.ts` rebuilds the response field by field, an unusable shape gives an error state, a `[debug]` line logs the response shape) along with the display changes (commits 3385100, 60a0e05, b7b8255, dd888c7). The temporary dev route `/api/dev/token-claims` is removed. Per [design note Decision 8](implementation/slice2a-design-note.md) (including the owner's recorded decision on the Decoded Tokens preamble) and `docs/solutionArchitecture.md` Principle 11. Sign-offs: `osa-compliance-specialist` and `oauth-oidc-jwt-specialist` approved with conditions; the owner accepted the demo-only risks recorded in criterion F.
   - **Identity Inspector Demo Reset (demo-only) — DONE (commit a7d0d97; owner browser-verified; `osa-compliance-specialist` APPROVED):** clears the user's own 16+/18+ records via `POST /api/demo-reset` and a confined Management API client. Owner-approved 2026-11-06. Design: [`slice2a-design-note.md`, Decision 8](implementation/slice2a-design-note.md). Agents involved: `storefront-engineer` (build), `auth0-specialist` (investigation), `solution-architect` (docs). The route is intentionally kept for reuse by other Solutions Engineers; its caveats are in the root `README.md`. `osa-compliance-specialist` reviewed the route, the Management M2M client and grant, and the Action from primary sources and approved with no blockers and no mandatory conditions (it did not run the tests or the browser flow); the accepted demo exception is recorded in [`slice2a-design-note.md`](implementation/slice2a-design-note.md), Decision 8. Related: the inspector's Claims card shows all four levels as "Not held" when logged out (Decision 8).
   - **Live status:** `/auth/profile` verified (owner, 2026-10-22). The record surviving a silent refresh is UNVERIFIED (the owner decided not to test it explicitly; the `beforeSessionSaved` hook preserves the previous value). The `__session` size baseline is 9,217 bytes (before six-key records); the owner declined a trim. No review is blocking.
   - **Live verification status:** the 16+ and 18+ ConnectID paths are confirmed working live (the earlier inconclusive 18+ result was an unpublished Persona inquiry template). The 18+ selfie path awaits the owner's test. Government ID remains provisional.
   - **Remaining for a live 18+ run of `/vault` (gating itself is done, commit 7f5db4c):** the 18+ selfie run (owner). The compliance-drafted Part 9 (s 108) interstitial wording is in place on `/vault` and awaits the owner's review on the website.
5. **Tenant wiring of the Action into the Deploy CLI (`deployment-manager`, `auth0-specialist`) — DONE as a deployable directory config; dry-run import passes, real apply not yet verified.**

`testing-strategist` delivers `docs/implementation/slice2a-ii-test-plan.md` (being updated for the redesign); implementation tasks are written test-first against it.

**Tasks and agents (in order):**
1. **Tenant prerequisite (user-owned):** built-in Persona connector removed from the PostLogin trigger (done).
2. **Action — reworked to the redesigned hand-off (`auth0-specialist` with `testing-strategist`; `persona-specialist` and `connectid-specialist` as needed),** as one CommonJS file, `auth0Tenant/actions/age-verification/age-verification.js`, with tests in `test/` (`behaviour.test.js`, `gates.js`, `golden/`); no bundle step. Done and verified (see Status). It implements the design note's Persona configuration decision (a completed government-ID inquiry yields no level until `id_age_comparison` is configured and a failing run observed; fails closed as inconclusive). Its gate is `npm test` (lint step SKIPPED while no linter is installed; not a pass). Deploy CLI config in `auth0Tenant/` is deployable (dry-run import passes; real apply not yet verified).
3. **Website — built (`storefront-engineer`):** guard configuration; level-parameterised guard (audience-less login, lazy per-audience token acquisition via MRRT, four-state guard; `/vault` minimum stays a config parameter `VAULT_MIN_LEVEL`, decided as `18plus_estimated`, fail closed if missing or invalid); pages (i)-(iii) (page (ii) `/age-check-not-confirmed` only if built per the design note's "Failure routing and page (ii) dependency" open question); generic verified `/community` page; `/vault` gated like `/community` (commit 7f5db4c; content is Slice 3b); no website return route or Persona key, and no Management API client except the demo-only one confined to the Demo Reset route ([design note, Decision 8](implementation/slice2a-design-note.md)); `.env.example` updated. Built: guard, `/community` pages (i), (iii) and verified, `loginParams`, design-boundary test; `/statutory-restriction` page deleted; page (ii) deliberately unbuilt (gated on Open Question 6); `/vault` gating done. Refreshed tokens are persisted via `proxy.ts` on gated paths (item 4); the `__session` size re-measure is open.
4. **Tenant steps (user / `auth0-specialist` / `deployment-manager`):** status scopes on both APIs; Allow Offline Access and consent skip; client grants including the gated scopes; `refresh_token.policies` for both audiences; per-threshold template secrets plus the Persona API key. Documented in `docs/implementation/slice2a-auth0-dashboard-setup.md`. Secrets, scopes and MRRT inventory, Deploy CLI (`deployment-manager`).
5. **Integration and manual checklist (`testing-strategist` gating; user and `auth0-specialist` executing):** tenant tests, end-to-end step-up and `returnTo`, per `docs/implementation/slice2a-ii-test-plan.md`. The owner has run the 16+ and 18+ ConnectID step-up flows in the browser. Still open: the 18+ selfie run, and recording the full live-tenant checklist (20 tests, the `VAULT_MIN_LEVEL` test, and the Server Component refresh persistence test in `docs/implementation/slice2a-auth0-dashboard-setup.md`) and the 18+ inspections as complete.
6. **Sign-off (`solution-architect` + `osa-compliance-specialist`):** joint sign-off on the implementation.
- `project-owner` sequences and tracks.

**Definition of Done (2a-ii):**
- [x] Remaining gate items cleared and recorded; design note updated to reflect outcomes
- [x] Built-in Persona connector removed from the PostLogin trigger (user confirmed)
- [ ] Action lives at `auth0Tenant/actions/age-verification/` (one file, `age-verification.js`, with `test/`), is reworked to the design note's redesigned hand-off with its test-first suite, regenerated golden fixture and mutation gate passing (`solution-architect` re-review closed by the owner), and deploys via Deploy CLI (dry-run import passes; real apply not yet verified)
- [x] Persona's `auth0-verify` endpoint confirmed live end to end for the 16+ and 18+ ConnectID paths (custom-domain handling and sandbox versus production not yet observed)
- [x] `/community` stays unlocked after verification (refreshed tokens persisted via `proxy.ts` on gated paths per the design note, Decision 2)
- [ ] `__session` cookie size re-measured (baseline 9,217 bytes predates the six-key records; trim declined by the owner)
- [ ] Tenant steps complete (status scopes, offline access, grants incl. gated scopes, `refresh_token.policies`, per-threshold secrets)
- [ ] Login is audience-less; Community token is acquired lazily via MRRT; unauthenticated user hitting `/community` is sent through login
- [ ] Guard renders the correct state per the design note: verified, page (i) interstitial (no auto-redirect), page (ii) `/age-check-not-confirmed` (only if built, per the design note's "Failure routing and page (ii) dependency" open question), page (iii) neutral failure; `/vault` is gated by the same guard at the 18+ minimum (Vault content is Slice 3b)
- [ ] Consent click starts step-up via `/auth/login` with the audience and gated scopes, and the user returns to `/community` (`returnTo`)
- [ ] Verified user reaches the generic `/community` page with `osa/claims['16plus_estimated']` true on the Community audience token; unverified or missing claim is denied
- [ ] Plain login and Tier 0 are never gated (criteria C)
- [x] Website holds no Persona key or return route, and no Management API client except the demo-only one confined to the Demo Reset route (design-boundary test passes)
- [ ] `docs/implementation/slice2a-ii-test-plan.md` satisfied and gated by `testing-strategist` (automated tests pass; recheck and live-tenant checklist open)
- [ ] Document-propagation tracker below fully closed
- [ ] `solution-architect` + `osa-compliance-specialist` jointly sign off the implementation (design-level sign-offs are given; `osa-compliance-specialist` built-result review passed with wording changes applied; `solution-architect` re-review closed by the owner)
- [x] Real-token-data Identity Inspector built test-first and confirmed working by the owner (2026-10-23), per design note Decision 8; `/api/dev/token-claims` removed
- [x] Identity Inspector Demo Reset (demo-only) browser-verified by the owner and approved by `osa-compliance-specialist` (commit a7d0d97; see the Demo Reset item under item 4)
- [x] Debug logs are kept deliberately in the demo code (project rule), so none are removed; closed as a decision, and they would need removing for any production use (Action: debug `console.log` calls including the reason-code lines, together with the I7 allowlist and behaviour-test filter; storefront: `[debug]` logging)
- [ ] Government-ID `id_age_comparison` minimum age configured (16 / 18) and an under-age run observed to FAIL before government ID is accepted (post-build; not a blocker for the first build; page (i) notice stays until then)

### Document-propagation tracker

Each item stays open until the owning agent confirms the document reads correctly against the current design note (no appended changelogs).

| Document / artifact | Owner | Status |
|---|---|---|
| `docs/implementation/slice2a-design-note.md` | `solution-architect` | Done (Decisions 1-8 final); both design sign-offs recorded 2026-10-14 |
| `docs/solutionArchitecture.md` | `solution-architect` | Done (current); read-through re-confirmed by `solution-architect` |
| `docs/implementation/slice2a-auth0-dashboard-setup.md` | `auth0-specialist` | Done (updated for the redesigned hand-off) |
| `docs/implementation/slice2a-persona-flow-confirmation.md`, `docs/implementation/slice2a-persona-verification.md` | `persona-specialist` | Done (updated for the redesigned hand-off) |
| `docs/implementation/slice2a-connectid-claim-review.md` | `oauth-oidc-jwt-specialist` (with `osa-compliance-specialist` and `connectid-specialist`) | Done (reframed around how a ConnectID result is recorded: stored method value, `osa/claims`, display-only `osa/record`; no minted `osa/acr`, `osa/amr` or `osa/ivm`) |
| `docs/implementation/slice2a-ii-test-plan.md` | `testing-strategist` | Done (updated for the redesigned hand-off and its gate) |
| `docs/implementation/slice2b-3b-test-plan.md` | `testing-strategist` | Present; linked from the Slice 2b and 3b sections |
| `docs/online-safety-act-summary.md` | `osa-compliance-specialist` | Confirmation pending against the design note's s 63DB and s 108 references |
| Coding rules: `AGENTS.md` (repo root) | user | Project gate; see the file |
| Slop score: `.claude/skills/slop-score` | user | Project gate; see the skill |
| `scripts/persona-inspect/` (tooling, not a doc) | `persona-specialist` | Present (untracked in git); confirm complete |
| Storefront code comments, guards, `.env.example` | `storefront-engineer` | Guards and code comments done (website built); `.env.example` update pending |
| Secrets, scopes and MRRT inventory | `deployment-manager` | Done as Deploy CLI config in `auth0Tenant/` (resource servers, client grants, refresh-token policies; secret values only in the gitignored `.config.json`); real apply not yet verified |

### Slice 2b — Community content

**Status:** Built; image review done; browser-verified by the owner. Image review by `pokemon-anime-content-specialist` is done (2026-10-23): all 12 generated placeholder images passed the safety criteria (Slice 2b images only; the Vault covers are owner-supplied, see Slice 3b); two generator fixes (the Bladesong cover's red wavy lines recoloured to teal/grey, the Meetup banner flames moved off the title) are applied and covered by the passing `scripts/generate-placeholder-art.test.mjs`. Any replacement image the owner supplies needs the same check. Design and corrections: [`docs/implementation/slice2b-design-note.md`](implementation/slice2b-design-note.md). Test plan (owner `testing-strategist`): [`docs/implementation/slice2b-3b-test-plan.md`](implementation/slice2b-3b-test-plan.md). `/community` feed and `/community/[postId]` sit behind the same guard (gated data read only after the guard passes; no data API); posts come from `lib/community/data/posts.json` (9 fictional posts, 3 seeded replies each); replies and the Like toggle are client state only; the demonstration statement sits beside the reply box; four placeholder PNGs are generated by `scripts/generate-placeholder-art.mjs` (one file each, replaceable by overwriting; skips existing files unless `--force`); the interstitial wording was revised per compliance (age-restricted social media platforms; the Lounge is a demonstration).

**Agents involved:**
- `pokemon-anime-content-specialist` — supplies mock community content, confirms it's appropriately Tier 1; image review done (2026-10-23)
- `storefront-engineer` — built the feed and post-detail pages behind the existing gate (from Slice 2a-ii); no data API
- `testing-strategist` — test plan for community feature behavior
- `project-owner` — sequences and confirms Definition of Done

**Remaining:** Playwright e2e for the reply flow not written (optional for the demo).

**Definition of Done (2b):**
- [x] Community feed and post detail work for verified Tier 1 users through the same guard
- [x] Content and images confirmed appropriately tiered by the Content Specialist (image review done 2026-10-23; the two generator fixes are applied)
- [x] Owner has viewed the pages in a browser

## Slice 3 — Tier 2: Collector's Vault

**Goal:** Same two-step pattern as Slice 2, at the 18+ threshold — first gate a single Vault route, then build out the R18+ mock content/experience. Also extend the token/scope contract to the MCP server so agentic tool calls enforce the same 18+ assurance.

**Status:** In progress. 3a is covered by the existing guard; 3b is built, image review done and browser-verified by the owner; 3c is unchanged and not started.

### Slice 3a — Route gate only

**Status:** Covered by the existing guard (`/vault` gated like `/community`, commit 7f5db4c); live 18+ items are tracked under Slice 2a-ii.

**Agents involved:**
- `project-owner`, `oauth-oidc-jwt-specialist` (defines the 18+ ACR/AMR/scope contract), `solution-architect`, `osa-compliance-specialist` (s 107/108 acceptance criteria), `auth0-specialist`, `persona-specialist`, `connectid-specialist`, `storefront-engineer`, `testing-strategist`, `deployment-manager`

**Definition of Done (3a):**
- Unverified user hitting `/vault` is sent through the 18+ step-up (consent page first, per the Slice 2a design note)
- Verified user reaches `/vault` with `access:collectors_vault` scope and the required `osa/claims` entry
- `solution-architect` + `osa-compliance-specialist` sign off

### Slice 3b — Vault content

**Status:** Built; image review done; browser-verified by the owner (see Slice 2b for the outcome and the replacement-image rule). Design and corrections: [`docs/implementation/slice3b-design-note.md`](implementation/slice3b-design-note.md). Test plan (owner `testing-strategist`): [`docs/implementation/slice2b-3b-test-plan.md`](implementation/slice2b-3b-test-plan.md). Slice 3b-2 is resolved for images: the owner's own JPEG covers are the source of truth. The richer `/vault` pages, image-review tooling and `detail` fields are deferred, not built ([`docs/implementation/slice3b-2-design-note.md`](implementation/slice3b-2-design-note.md)). `/vault` grid and `/vault/[id]` detail sit behind the same guard; 8 invented likely-R18+ (self-assessed) products live in `lib/store/data/vault/catalog.json` and never appear in `/catalog`, search, home or the public catalog API; shared product components carry the R18+ badge and the consumer-advice line (the once-per-page Vault demo notice, `VAULT_DEMO_NOTICE`, is deliberately blank); `18plus_estimated` is in the catalog label hierarchy; cart add returns 404 for unverified callers, and `createOrder` re-checks every line per call, with the confirm route returning the 403 message that points to `/vault`; eight owner-supplied JPEG covers. The catalog loader no longer filters content: it only loads the file, skipping and logging any item with a bad id prefix or non-18+ `minVerification` label (see the design note). Storefront: 424 tests passing (2026-12-22); a test-glob guard was added; `sharp` is a devDependency (lockfile edited by hand: run one online `npm install` to confirm).

**Agents involved:**
- `pokemon-anime-content-specialist` — approves the mock content; image review done (2026-10-23)
- `storefront-engineer` — built the Vault grid, detail pages and purchase checks
- `testing-strategist`, `project-owner`

**Remaining:** Playwright e2e for the Vault purchase flow not written (optional for the demo); the `npm install` lockfile confirmation.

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
- Content sub-slices (`2b`, `3b`) are built; they shared the `renderGatedArea` refactor, which is done. The MCP sub-slice (`3c`) is independent and not started.
