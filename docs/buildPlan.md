# Build Plan

This is the living source of truth for slice sequencing and status. See [`docs/multiAgentDesign.md`](multiAgentDesign.md) for the agent team's design rationale — that document should not need to change as slices progress; this one will.

## Slice 1 — Tier 0: Public Storefront

**Goal:** Browse the online store and view age-appropriate (all-ages) catalog material with no login required. Checking out and completing a mock purchase requires a logged-in user, so basic Auth0 authentication (login / create account) is in scope here — this is plain identity, not age verification. No age-verification complexity (Persona/ConnectID, step-up ACR levels) belongs in this slice; that starts in Slice 2.

**Status:** Not started

### Slice 1a — Reusable design conversation (before implementation)

Catalog data, checkout, and login are each going to be driven a second time later — by `mcp-server-engineer` in Slice 3c (`search_catalog`, `purchase_r18_item`, and any Tier 1/Tier 2 equivalents) — so the shape of the catalog model, the checkout flow, and the login mechanism needs to be agreed *before* `storefront-engineer` builds it, not retrofitted afterward.

**Participants:** `solution-architect` (facilitates and makes the final call), `mcp-server-engineer`, `storefront-engineer`, `auth0-specialist`. This is a genuine multi-way conversation between these four, not a series of one-off handoffs.

**Questions this conversation must answer:**
- Where does catalog data live and in what shape, such that both the web UI and an MCP tool can query it without duplicating or diverging logic (e.g. a shared catalog service/module both call, rather than the MCP server re-implementing its own catalog access)?
- Is checkout a shared backend operation (e.g. a single cart/order API route) that both the storefront UI and an MCP tool call, or does the MCP server need its own checkout path? Prefer one shared operation unless there's a concrete reason to diverge.
- How does login/authentication work for an MCP-driven session versus a browser session — same Auth0 tenant and token shape, but does the MCP client authenticate a real user account (so a purchase is attributable to the same account a human would use), or does it need a distinct flow? `auth0-specialist` owns this answer.
- What does this imply for Slice 3c's `purchase_r18_item` and any Tier 0/Tier 1 purchase-equivalent tool now, even though those tools aren't built until later — the point is to not build Slice 1's checkout in a way that has to be reworked when Slice 3c arrives.

**Output:** A short shared design note (appended to this slice or linked from it) stating the agreed shape, before `storefront-engineer` starts building. `solution-architect` signs off that the design is genuinely reusable, not just declared to be.

### Slice 1b — Implementation

**Goal:** Browse the online store and view age-appropriate (all-ages) catalog material with no login required. Checking out and completing a mock purchase requires a logged-in user, so basic Auth0 authentication (login / create account) is in scope here — this is plain identity, not age verification. No age-verification complexity (Persona/ConnectID, step-up ACR levels) belongs in this slice; that starts in Slice 2.

**Agents involved:**
- `project-owner` — sequences this slice, defines Definition of Done
- `pokemon-anime-content-specialist` — supplies/approves catalog content (books, plushies, booster packs) and confirms it's genuinely all-ages
- `auth0-specialist` — configures basic Auth0 login/sign-up (Universal Login, session handling) so a user can create an account and authenticate before checkout, per the Slice 1a design note; no age-verification Actions, no ACR/AMR, no Persona/ConnectID involvement at this stage
- `storefront-engineer` — builds the catalog browse UI (no login required), product pages, cart, the login/sign-up entry point at checkout, and the mock checkout flow for authenticated users, per the Slice 1a design note
- `testing-strategist` — defines the TDD plan for catalog browsing (anonymous), login/sign-up, and checkout (authenticated) before implementation
- `deployment-manager` — stands up the environment needed to demo this slice, including base Auth0 tenant setup

**Not involved in this slice:** `osa-compliance-specialist`, `oauth-oidc-jwt-specialist`, `persona-specialist`, `connectid-specialist` — Tier 0 has no age-verification or statutory step-up surface. Basic login is an identity concern, not a compliance one, so the OSA Compliance Specialist and the ACR/AMR contract don't apply until Slice 2. `mcp-server-engineer` does not build MCP tools yet (that's Slice 3c) but has already shaped the reusable design in Slice 1a.

**Definition of Done:**
- Slice 1a's design note exists and is signed off by `solution-architect`
- Catalog browsing works with no login required
- A user can create an account and log in via Auth0 before checkout
- Mock checkout completes end-to-end for an authenticated user (no real payment processing needed)
- Content is confirmed all-ages appropriate by the Content Specialist
- Testing Strategist's test plan is satisfied

## Slice 2 — Tier 1: Community Fan Lounge

**Goal:** Two steps — first, gate a single Lounge route behind 16+ verification; then build out the mock community board/groups/posting experience behind that gate.

**Status:** Not started (blocked on Slice 1)

### Slice 2a — Route gate only

**Agents involved:**
- `project-owner` — sequences this sub-slice
- `oauth-oidc-jwt-specialist` — defines the `16plus:estimated` / `16plus:verified` ACR values, AMR array values, and `read:community_lounge`/`write:community_lounge` scopes
- `solution-architect` — signs off the technical shape of the step-up flow
- `osa-compliance-specialist` — states s 63C/63D/63DB acceptance criteria for this gate
- `auth0-specialist` — builds the Post-Login Action redirect and back-channel check
- `persona-specialist` + `connectid-specialist` — collaborate with `auth0-specialist` on the Persona/ConnectID hosted-UI options presented side by side (s 63DB non-government-alternative requirement); escalate disagreements to `solution-architect`
- `storefront-engineer` — implements the `/lounge` route guard and middleware check against the contract from `oauth-oidc-jwt-specialist`
- `testing-strategist` — test plan for the step-up flow (unit: claim resolution; integration: full redirect/resume cycle)
- `deployment-manager` — updates environment config for Auth0 tenant + Persona/ConnectID secrets

**Definition of Done (2a):**
- Unauthenticated/unverified user hitting `/lounge` is redirected to step-up verification
- Verified user reaches `/lounge` with correct scopes on their token
- `solution-architect` + `osa-compliance-specialist` jointly sign off compliance

### Slice 2b — Community content

**Agents involved:**
- `pokemon-anime-content-specialist` — supplies mock community board/group/posting content, confirms it's appropriately Tier 1 (not Tier 0, not Tier 2)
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
- `project-owner`, `oauth-oidc-jwt-specialist` (defines `18plus:verified` ACR/AMR/scope), `solution-architect`, `osa-compliance-specialist` (s 107/108 acceptance criteria), `auth0-specialist`, `persona-specialist`, `connectid-specialist` (high-assurance verification methods only — e.g. `connect_id`/`bank_id` or `id_document`+`facial_liveness`, not the lower-friction Tier 1 methods), `storefront-engineer`, `testing-strategist`, `deployment-manager`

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
- `mcp-server-engineer` — implements `search_catalog`, `get_lounge_posts`, `post_lounge_message`, `purchase_r18_item` tools per the PRD's MCP Tool Access Control Matrix, reusing the token/scope contract already established in Slices 2–3
- `oauth-oidc-jwt-specialist` — confirms the MCP server's OAuth 2.1 step-up challenge responses are spec-correct
- `solution-architect` + `osa-compliance-specialist` — sign off that agentic access enforces the same statutory gates as the web routes

**Definition of Done (3c):**
- MCP tool calls without sufficient scope/ACR receive a correct OAuth 2.1 step-up challenge
- Tool access matrix matches the PRD exactly

## Notes for the Project Owner

- Update each slice's **Status** field as work progresses: `Not started` → `In progress` → `Blocked: <reason>` → `Done`.
- Do not start a slice's route-gate sub-slice (`2a`, `3a`) until the previous slice's Definition of Done is met — this plan is intentionally sequential, not parallel, since each tier's compliance sign-off depends on the previous tier existing.
- Content sub-slices (`2b`, `3b`) and the MCP sub-slice (`3c`) may run in parallel with each other once their respective route gate is done, since they don't share implementation surface.
