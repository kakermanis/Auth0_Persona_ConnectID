# Build Plan

**Owner:** `project-owner`. **Scope:** slice sequencing, status, agent involvement, Definition of Done. For design rationale and resolved decisions, see the linked slice design note(s) and `docs/solutionArchitecture.md`.

This is the living source of truth for slice sequencing and status. See [`docs/multiAgentDesign.md`](multiAgentDesign.md) for the agent team's design rationale — that document should not need to change as slices progress; this one will.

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

## Slice 2 — Tier 1: Community Fan Lounge

**Goal:** Two steps — first, gate a single Lounge route behind 16+ verification; then build out the mock community board/groups/posting experience behind that gate.

**Status:** Not started — no longer blocked, since Slice 1 is done.

### Slice 2a — Route gate only

**Agents involved:**
- `project-owner` — sequences this sub-slice
- `oauth-oidc-jwt-specialist` — defines the ACR/AMR/scope contract for this gate
- `solution-architect` — signs off the technical shape of the step-up flow
- `osa-compliance-specialist` — states s 63C/63D/63DB acceptance criteria for this gate
- `auth0-specialist` — builds the Post-Login Action redirect and back-channel check
- `persona-specialist` + `connectid-specialist` — provide the Persona/ConnectID hosted-UI options (s 63DB non-government-alternative requirement); escalate disagreements to `solution-architect`
- `storefront-engineer` — implements the `/lounge` route guard and middleware check
- `testing-strategist` — test plan for the step-up flow
- `deployment-manager` — updates environment config for Auth0 tenant + Persona/ConnectID secrets

**Definition of Done (2a):**
- Unauthenticated/unverified user hitting `/lounge` is redirected to step-up verification
- Verified user reaches `/lounge` with correct scopes on their token
- `solution-architect` + `osa-compliance-specialist` jointly sign off compliance

### Slice 2b — Community content

**Agents involved:**
- `pokemon-anime-content-specialist` — supplies mock community content, confirms it's appropriately Tier 1
- `storefront-engineer` — builds the board/groups/posting UI and API routes behind the existing gate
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

## Notes for the Project Owner

- Update each slice's **Status** field as work progresses: `Not started` → `In progress` → `Blocked: <reason>` → `Done`.
- Do not start a slice's route-gate sub-slice (`2a`, `3a`) until the previous slice's Definition of Done is met — this plan is intentionally sequential, not parallel, since each tier's compliance sign-off depends on the previous tier existing.
- Content sub-slices (`2b`, `3b`) and the MCP sub-slice (`3c`) may run in parallel with each other once their respective route gate is done, since they don't share implementation surface.
