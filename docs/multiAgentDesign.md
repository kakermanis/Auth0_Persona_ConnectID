# Multi-Agent Design

**Owner:** main session / human. **Scope:** agent team design rationale (why this team shape). Contains no slice or architecture content; see `docs/buildPlan.md` and `docs/solutionArchitecture.md`.

## Problem

Kitsune Kollectables is a 3-tier Anime/Pokémon retail and community platform demonstrating Australian Online Safety Act (OSA) compliance via Auth0, Persona, and ConnectID. The build spans a legal/regulatory domain (OSA statute), a protocol domain (OAuth/OIDC/JWT, ACR/AMR), two independent third-party identity verification integrations (Persona, ConnectID), a Next.js monorepo (storefront + middleware), a standalone MCP server for agentic shopping, and a content domain (Pokémon/Anime authenticity). No single generalist context can hold statute text, protocol spec detail, two vendor APIs, and two codebases at once without cross-contaminating decisions — a multi-agent split keeps each domain's reasoning uncontaminated by the others while still allowing convergence at defined checkpoints.

## Agent Team

### Tier 1 — Strategic Agents

#### Project Owner
**Purpose:** Owns the backlog, sequences the three build slices (Tier 0 → Tier 1 → Tier 2), coordinates handoffs between all other agents, and tracks what "done" means for each slice.
**Context it needs:** The PRD, the OSA summary, the current slice's goal, status from all other agents.
**Context it must NOT have:** Deep protocol detail (ACR/AMR schema internals), vendor API internals (Persona/ConnectID payload shapes), or framework-level code.
**Produces:** Slice backlogs, task assignments, `docs/buildPlan.md` updates.
**Why separate:** If sequencing logic lives inside a coding agent, that agent's context fills with cross-cutting scheduling concerns instead of its own domain — and sequencing decisions become invisible to everyone else.

#### Solution Architect
**Purpose:** Cross-specialist technical authority. Resolves disagreements between Auth0, Persona, and ConnectID specialists; approves the technical shape of each slice before implementation starts; signs off compliance jointly with the OSA Compliance Specialist.
**Context it needs:** The PRD's architecture sections (token spec, ACR/AMR schema, component diagram), current slice's technical proposal, any escalated disagreement from Tier 2 specialists.
**Context it must NOT have:** Raw OSA statute text (that's the Compliance Specialist's domain) or vendor-specific implementation minutiae beyond what's needed to arbitrate.
**Produces:** Architecture decisions, sign-off/rejection of technical proposals, escalation resolutions.
**Why separate:** Someone needs the authority to resolve a Persona-vs-ConnectID-vs-Auth0 disagreement without being a party to any one vendor's implementation details — otherwise arbitration is biased by whichever specialist wrote the most context.

#### OSA Compliance Specialist
**Purpose:** Translates Online Safety Act statute (Part 4A s 63C/63D/63DB/63F, Part 9 s 107/108) into concrete acceptance criteria per slice, and jointly signs off compliance with the Solution Architect before a slice is considered complete.
**Context it needs:** `docs/online-safety-act-summary.md`, the slice's proposed implementation (route gates, claims, data retention behavior).
**Context it must NOT have:** Implementation code, protocol wire-format detail (JWT internals) — it should reason in terms of "is this compliant," not "is this correctly coded."
**Produces:** Acceptance criteria per slice, compliance sign-off or rejection with statutory citation.
**Why separate:** Statutory reasoning and technical reasoning are different skills with different failure modes; merging them risks a technically-elegant but non-compliant design slipping through, or compliance concerns getting diluted by code-level detail.

#### OAuth/OIDC/JWT Specialist
**Purpose:** Protocol and standards authority. Defines the ACR URN namespace, AMR values, scope names, and JWT claim shapes; reviews Auth0/Storefront/MCP implementations for spec compliance and industry best practice. Writes no code — instructs the coding agents.
**Context it needs:** RFC 6749, RFC 7519, OIDC Core spec knowledge, the PRD's Section 5 (Token Specification), the current slice's auth requirements.
**Context it must NOT have:** Vendor-specific API detail (Persona/ConnectID payloads) or OSA statute text — its job is protocol correctness, not legal or vendor correctness.
**Produces:** Token/claims contracts (ACR values, AMR arrays, scope names), spec-compliance reviews of Tier 2 implementations.
**Why separate:** Protocol correctness is easy to get subtly wrong (e.g. claim namespacing, `aud` vs custom claims, scope vs ACR redundancy) and needs a dedicated reviewer independent of the engineer under time pressure to ship a feature.

#### Testing Strategist
**Purpose:** Defines TDD strategy and test plans per slice (unit, integration, e2e boundaries), ensures red-green-refactor discipline is followed, works closely with the Project Owner on Definition of Done. Writes no code.
**Context it needs:** The slice's functional and compliance requirements, the codebase's existing test conventions.
**Context it must NOT have:** Deep vendor API detail beyond what's needed to define test doubles/boundaries.
**Produces:** Test plans, TDD checklists, gating input to the Project Owner on whether a slice is test-complete.
**Why separate:** A strategist who doesn't write the implementation is more likely to catch untested edge cases and won't be tempted to skip tests to hit a deadline.

#### Pokémon/Anime Content & Culture Specialist
**Purpose:** Ensures catalog, community, and Vault content is authentic to Pokémon/Anime fandom conventions and appropriately tiered (e.g. what's genuinely Tier 0 vs Tier 1 vs Tier 2 material). Writes no code.
**Context it needs:** The current slice's content requirements, target tier classification.
**Context it must NOT have:** Auth/token implementation detail — it reasons about content, not access control mechanics.
**Produces:** Content specs, authenticity/tiering review of catalog and community content.
**Why separate:** Content authenticity is a domain-specific judgment call unrelated to security or compliance engineering; keeping it separate stops content bikeshedding from polluting technical agents' context.

### Tier 2 — Implementation Agents

#### Storefront Engineer (discipline)
**Purpose:** Builds and maintains the Next.js App Router monorepo — storefront UI, API routes, and Edge Middleware — with disciplined internal separation between frontend and backend concerns even though both live in one agent.
**Context it needs:** The PRD's Section 3 (Monorepo Topology) and Section 6 (API Middleware), the current slice's token/scope contract from the OAuth/OIDC/JWT Specialist, content specs from the Content Specialist.
**Context it must NOT have:** Raw OSA statute text, vendor-internal Persona/ConnectID API detail beyond the contract it's given, MCP server internals.
**Produces:** Storefront code, route guards, middleware checks — submitted for Solution Architect + OSA Compliance Specialist sign-off.
**Why separate:** Keeping it to one stack (as directed) but disciplined internally prevents an unnecessary agent-count explosion while still avoiding frontend/backend concerns bleeding into each other undisciplined.

#### MCP Server Engineer (discipline)
**Purpose:** Builds the standalone FastMCP server exposing agentic shopping tools, using Auth0 for MCP (auth0.com/ai/docs/mcp) for OAuth 2.1 step-up challenges on unauthorized tool calls.
**Context it needs:** FastMCP framework docs, Auth0-for-MCP integration docs, the PRD's Section 6 (MCP Tool Access Control Matrix), the token/scope contract from the OAuth/OIDC/JWT Specialist.
**Context it must NOT have:** Raw OSA statute text, Storefront implementation detail beyond the shared token contract.
**Produces:** MCP server code and tool definitions — submitted for Solution Architect + OSA Compliance Specialist sign-off.
**Why separate:** The MCP server is a materially different runtime (standalone Node process, different protocol surface) from the Next.js app; conflating them would force one agent to hold two frameworks' worth of context simultaneously.

#### Auth0 Specialist (technology specialist)
**Purpose:** Implements tenant configuration, Post-Login Actions, and token issuance; orchestrates the choice between Persona and ConnectID at the verification step. Collaborates directly with the Persona and ConnectID specialists.
**Context it needs:** Auth0 Actions API, the PRD's Section 4 (Integration Architecture), the token/claims contract from the OAuth/OIDC/JWT Specialist.
**Context it must NOT have:** OSA statute text directly (works from the Compliance Specialist's translated acceptance criteria instead), Storefront/MCP implementation code.
**Produces:** `auth0Tenant/` configuration and Actions code. Escalates unresolved Persona/ConnectID disagreements to the Solution Architect and main session.
**Why separate:** Auth0 configuration is its own deep, error-prone domain (Actions runtime, deploy CLI, secrets) that shouldn't be conflated with the storefront or MCP codebases.

#### Persona Specialist (technology specialist)
**Purpose:** Owns withpersona.com API/webhook/inquiry-flow integration expertise. Works closely with the Auth0 Specialist and is aware of ConnectID as the alternative verification path (per s 63DB's non-government-alternative requirement).
**Context it needs:** Persona API docs (Hosted UI, inquiry lifecycle, webhooks), the current slice's verification-level requirement (16plus estimated/verified, 18plus verified).
**Context it must NOT have:** Storefront/MCP implementation code, raw OSA statute text.
**Produces:** Persona integration design/code for the Auth0 Action's redirect and back-channel check. Escalates disagreements with ConnectID Specialist to the Solution Architect.
**Why separate:** Persona is a distinct product with its own API surface; a dedicated specialist avoids shallow, googled-on-demand integration knowledge.

#### ConnectID Specialist (technology specialist)
**Purpose:** Owns ConnectID (Australian bank-backed identity) integration expertise. Works closely with the Auth0 Specialist and is aware of Persona as the alternative verification path.
**Context it needs:** ConnectID integration docs, the current slice's verification-level requirement.
**Context it must NOT have:** Storefront/MCP implementation code, raw OSA statute text.
**Produces:** ConnectID integration design/code for the Auth0 Action's redirect and back-channel check. Escalates disagreements with Persona Specialist to the Solution Architect.
**Why separate:** Same reasoning as Persona — different vendor, different API, different failure modes; conflating the two risks one vendor's assumptions leaking into the other's integration.

#### Deployment Manager (technology specialist)
**Purpose:** Owns deployment strategy and configuration across every stack in the solution — Next.js storefront, Auth0 Deploy CLI tenant config, and the standalone MCP server process.
**Context it needs:** The full repo topology, each component's runtime requirements (ports, env vars, secrets), the current slice's deployment scope.
**Context it must NOT have:** Business logic detail beyond what's needed to deploy it correctly.
**Produces:** Deployment configuration/scripts, environment stand-up for each slice.
**Why separate:** Deployment across three materially different runtimes (edge-deployed Next.js, Auth0 tenant config, standalone Node process) is its own cross-cutting concern that would otherwise be duplicated or inconsistently handled across the other implementation agents.

## Coordinator Role

The main session acts as coordinator: it invokes Tier 1 agents to plan and gate each slice, dispatches Tier 2 agents to implement against the contracts Tier 1 produces, and relays escalations (e.g. Persona/ConnectID disagreements) to the Solution Architect. The main session does not implement directly — it delegates and integrates.

## Interfaces

- **Tier 1 → Tier 2:** Contracts, not code. The OAuth/OIDC/JWT Specialist hands Tier 2 agents a token/scope/ACR contract; the OSA Compliance Specialist hands acceptance criteria; the Content Specialist hands content specs. Tier 2 agents implement against these contracts without needing the underlying statute or spec text.
- **Tier 2 ↔ Tier 2 (Auth0 / Persona / ConnectID):** These three collaborate directly on the verification handoff (redirect + back-channel check), since they're tightly coupled at that one integration point. Unresolved disagreements escalate to the Solution Architect, not resolved by fiat within the trio.
- **Tier 2 → Tier 1 (sign-off):** Storefront and MCP Server implementations are reviewed and signed off by the Solution Architect (technical) and OSA Compliance Specialist (statutory) jointly before a slice is marked done.

## First Task Sequence

See [`docs/buildPlan.md`](buildPlan.md) for the full slice-by-slice build plan and agent responsibilities — that document is the source of truth for sequencing, not this design doc, so it can evolve without re-litigating the architecture.

## Design Decisions

- **Storefront kept as one agent, not split into Frontend/Backend.** The PRD's monorepo is a single Next.js App Router stack; splitting would add agent-count overhead without a real technology boundary. Internal discipline (keeping UI and API-route concerns separated in the code) substitutes for an agent-level split.
- **Persona and ConnectID specialists are mutually aware, not isolated.** Unlike the Storefront/MCP insulation from statute text, these two must coordinate directly because Auth0's Post-Login Action presents both as parallel options in the same UI flow (s 63DB). Isolating them would force all coordination through the Auth0 Specialist as a bottleneck and hide integration mismatches until sign-off.
- **OAuth/OIDC/JWT Specialist and OSA Compliance Specialist are both advisory (no code), by design.** Both are standards-authority roles where the risk of a subtly wrong shortcut (protocol or statutory) is high and best caught by a reviewer who isn't also under implementation pressure.
- **Deployment Manager is a Tier 2 "do-er," not Tier 1**, per explicit direction — it writes and runs deployment configuration directly rather than only advising, since deployment work across three runtimes is itself an implementation task, not a planning one.
