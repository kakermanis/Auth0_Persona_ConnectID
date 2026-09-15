# Build Plan

This is the living source of truth for slice sequencing and status. See [`docs/multiAgentDesign.md`](multiAgentDesign.md) for the agent team's design rationale — that document should not need to change as slices progress; this one will.

## Slice 1 — Tier 0: Public Storefront

**Goal:** Browse the online store, view age-appropriate (all-ages) catalog material, complete a mock purchase/checkout. No authentication or age-verification complexity — Tier 0 is frictionless by design.

**Status:** Not started

**Agents involved:**
- `project-owner` — sequences this slice, defines Definition of Done
- `pokemon-anime-content-specialist` — supplies/approves catalog content (books, plushies, booster packs) and confirms it's genuinely all-ages
- `storefront-engineer` — builds the catalog browse UI, product pages, cart, and mock checkout flow
- `testing-strategist` — defines the TDD plan for catalog browsing and checkout before implementation
- `deployment-manager` — stands up the environment needed to demo this slice

**Not involved in this slice:** `solution-architect`, `osa-compliance-specialist`, `oauth-oidc-jwt-specialist`, `auth0-specialist`, `persona-specialist`, `connectid-specialist`, `mcp-server-engineer` — Tier 0 has no auth or verification surface, so these agents have nothing to contribute yet.

**Definition of Done:**
- Catalog browsing works with no login required
- Mock checkout completes end-to-end (no real payment processing needed)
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
