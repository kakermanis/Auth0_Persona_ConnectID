# Solution Architecture

**Owner:** `solution-architect`. **Scope:** the current durable, cross-slice architecture — states what the architecture is, concisely, plus a terse decision log. **Must NOT contain:** the reasoning behind a decision, tradeoff discussion, or conversation history — each principle below links to the slice design note (e.g. `docs/slice1a-design-note.md`) that produced it; read there for *why*, not here.

## Component Architecture

The full statutory/component model (3-tier access, OSA classification per tier, and the end-to-end integration diagram covering the Next.js app, Auth0 tenant, Persona/ConnectID, and the MCP server) is defined in `docs/KitsuneKollective_PRD.md` §§1–3 and is not duplicated here — treat those diagrams as the authoritative high-level picture.

This document adds the cross-slice detail the PRD's diagrams don't carry: how the pieces the PRD names actually pass a caller's identity and authorization context down to the shared domain logic, across both the browser and MCP entry points.

```mermaid
flowchart TD
    subgraph Web["BROWSER PATH (built: Slice 1b onward)"]
        direction TB
        Browser["Browser<br/>(human user)"]
        NextApp["Next.js Storefront<br/>storefront/app/*<br/>pages, API routes, middleware"]
        AuthSDK["Auth0 Next.js SDK<br/>(session cookie helpers)"]
    end

    subgraph MCPPath["MCP PATH (built: Slice 3c)"]
        direction TB
        MCPClient["MCP Client<br/>(AI agent)"]
        MCPServer["Standalone MCP Server<br/>storefront/mcp/server.ts<br/>tool definitions + access control"]
        RS["Auth0 Resource Server<br/>(MCP API — RS256,<br/>rfc9068_profile_authz, enforce_policies)"]
    end

    subgraph Shared["storefront/lib/store/* — shared domain logic, imported by both paths"]
        direction TB
        Catalog["catalog.ts<br/>listCatalogItems(ctx) / searchCatalog(q, ctx)<br/>resolves VerificationContext against each item's<br/>minVerification label via a one-directional hierarchy"]
        Carts["carts.ts<br/>addToCart(userId, item) / getCart(userId) / clearCart(userId)<br/>per-user, append-only"]
        Orders["orders.ts<br/>createOrder(userId)<br/>reads + clears the user's cart via carts.ts"]
        Data["catalog.json<br/>(item records, each with a minVerification label)"]
        Catalog --> Data
        Orders --> Carts
    end

    Tenant["AUTH0 TENANT<br/>single tenant, single user model<br/>issues session cookie (browser) or bearer access token (MCP)<br/>both ultimately carry the same sub + osa/* assurance claims"]

    Browser -->|"HTTP request, cookie attached"| NextApp
    NextApp -->|"resolve session"| AuthSDK
    AuthSDK -->|"validate against"| Tenant
    NextApp -->|"construct VerificationContext<br/>from session claims"| Catalog
    NextApp -->|"resolve userId from session sub"| Carts
    NextApp -->|"resolve userId, call createOrder"| Orders

    MCPClient -->|"OAuth 2.1 auth-code + PKCE<br/>(opens browser, real user logs in)"| Tenant
    Tenant -->|"user-bound access token<br/>aud = MCP Resource Server identifier"| MCPClient
    MCPClient -->|"tool call, bearer token attached"| MCPServer
    MCPServer -->|"validate token signature/aud/scope against"| RS
    RS -.->|"issuer / same user records as"| Tenant
    MCPServer -->|"construct VerificationContext<br/>from validated token claims"| Catalog
    MCPServer -->|"resolve userId from token sub,<br/>call createOrder against the same per-user cart"| Orders
```

Both entry points resolve to a `userId` and a `VerificationContext` before touching `lib/store` (Principles 2, 4, 5), and both read/write the same per-user cart (Principle 3). For the full walkthrough of this diagram and why each step is shaped this way, see [`slice1a-design-note.md` § Solution Architect Review → Component Flow Diagram](slice1a-design-note.md#component-flow-diagram).

## Core Architectural Principles

These are durable, cross-slice rules. Each is stated as current truth; where a rule was contested or reversed during a slice's design conversation, that history lives in the originating slice's design note, not here.

### 1. `lib/store` module boundary

Catalog, cart, and order domain logic live in `storefront/lib/store/` as plain, framework-agnostic TypeScript modules (`catalog.ts`, `carts.ts`, `orders.ts`) — no imports from `next/server`, no cookie/session APIs, no dependency on how a caller authenticated. Both the Next.js storefront and the standalone MCP server import these modules directly; no caller re-implements domain logic independently.

*Decided in: [`slice1a-design-note.md` § Decisions → Catalog data](slice1a-design-note.md#decisions), [§ Checkout / Cart](slice1a-design-note.md#checkout--cart).*

### 2. Identity model

Both the browser and MCP paths authenticate against the same Auth0 tenant and resolve to the same underlying user account. Every `lib/store` function that needs a principal takes a plain `userId` string derived from the Auth0 `sub` claim — never a session ID, never a channel-specific identifier, and never via a machine-to-machine/client-credentials flow. Inbound MCP authorization is real-user OAuth 2.1 authorization-code-with-PKCE against Auth0 Universal Login, with the MCP server registered as its own Auth0 Resource Server/API (RS256, `rfc9068_profile_authz` dialect, `enforce_policies: true`).

*Decided in: [`slice1a-design-note.md` § Decisions → Consistent user identification across channels](slice1a-design-note.md#consistent-user-identification-across-channels-closed-principle), [§ Login / authentication for MCP vs browser](slice1a-design-note.md#login--authentication-for-mcp-vs-browser).*

### 3. Per-user, cross-channel state

State that belongs to a user (currently: shopping carts) is tracked by `userId`, not by session, and is additive (appended to) rather than overwritten on each write — this is what enables cross-channel continuity (add via web, check out via MCP, or vice versa). **On the web (browser) entry point only:** an anonymous localStorage-backed cart exists pre-login; on successful authentication, it merges into the per-user server cart via the existing API, then clears. This is a web-UI-specific staging mechanism; MCP calls (which are always authenticated per Principle 2) do not use an anonymous cart mode. The shared per-user server cart (`carts.ts`) is unchanged and handles only authenticated `userId`-keyed state.

*Decided in: [`slice1a-design-note.md` § Decisions → Checkout / Cart](slice1a-design-note.md#checkout--cart) (foundation); [`slice1_5-notes.md` § Decision 3](slice1_5-notes.md#decision-3-cart-before-login--post-login-redirect) (anonymous pre-login cart mechanism).*

### 4. Verification/claims hierarchy

The three OSA-driven assurance claims (`16plus_estimated`, `16plus_verified`, `18plus_verified`, per PRD §4.2/§5.1) are stored independently in `app_metadata`. **Access resolution** is a one-directional hierarchy layered on top of that independent storage: `18plus_verified` satisfies any requirement gated at `18plus_verified`, `16plus_verified`, or `16plus_estimated`; `16plus_verified` satisfies `16plus_verified` or `16plus_estimated`; `16plus_estimated` satisfies only itself — never the reverse.

Any content or feature gated by these claims uses a minimum-required-claim label (the literal claim name, e.g. `minVerification: '18plus_verified'`); a missing or unrecognized label defaults to the most restrictive claim (`18plus_verified`) — secure-by-default.

*Decided in: [`slice1a-design-note.md` § Decisions → Catalog data](slice1a-design-note.md#decisions) (the hierarchy/labeling rules) and [§ Challenges & Assessment](slice1a-design-note.md#challenges--assessment) (the `osa-compliance-specialist` statutory verdict and its one-directionality condition).*

### 5. Defense-in-depth, applied at each real gate

Callers never pass a trusted tier/scope value directly — every layer that grants access constructs its own `VerificationContext` from claims it actually holds and hands that context, not a derived number, to the shared domain logic, which alone resolves what it unlocks (Principle 4). Nothing may be added to a user's cart without first passing a `VerificationContext`-filtered catalog query — there is no route that adds an item to a cart by ID alone.

*Decided in: [`slice1a-design-note.md` § Decisions → Catalog data](slice1a-design-note.md#decisions) ("View and purchase share one gate") and [§ Challenges & Assessment](slice1a-design-note.md#challenges--assessment).*

### 6. Post-login return-to-origin

Any UI entry point that initiates a sign-in flow (currently `AccountDropdown.tsx`, `AddToCartButton.tsx`, `CatalogCard.tsx`, `PaymentView.tsx`; more will be added in Slices 2–3 for gating additional features) must pass `returnTo={encodeURIComponent(window.location.pathname)}` as a query parameter to the `/auth/login` route. After successful authentication, the Auth0 SDK redirects the user to the originating page rather than a fixed landing page. This preserves UX continuity (e.g., clicking "Sign in" from a catalog item returns you to that item, not to home) and applies uniformly across all sign-in entry points.

*Decided in: [`slice1_5-notes.md` § Decision 3](slice1_5-notes.md#decision-3-cart-before-login--post-login-redirect) (mechanism verification and implementation pattern).*

### 7. Expected eventual network boundary for the MCP server

`lib/store`'s plain-module design (Principle 1) supports being called either in-process or through a future thin network/API layer without rework. The current expectation is that a real deployment eventually runs the MCP server in a different network boundary from the storefront; when that hop is introduced, the required mechanism is **RFC 8693 Token Exchange / On-Behalf-Of** — never client-credentials/M2M, per Principle 2.

*Decided in: [`slice1a-design-note.md` § Decisions → Login / authentication for MCP vs browser](slice1a-design-note.md#login--authentication-for-mcp-vs-browser) and [§ Determined-Later Items #3](slice1a-design-note.md#determined-later-items).*

## Status by Component

| Component | Status | Slice |
|---|---|---|
| 3-tier component architecture, statutory mapping (PRD §1–2) | Designed | N/A (PRD-level) |
| `lib/store` module boundary (`catalog.ts`, `carts.ts`, `orders.ts`) | Designed, not yet built | Slice 1a designed → Slice 1b builds |
| Catalog data + `VerificationContext` filtering, `minVerification` labeling | Designed, not yet built | Slice 1b |
| Per-user cart + checkout (`createOrder(userId)`) | Designed, not yet built | Slice 1b |
| Basic Auth0 login/sign-up (browser, cookie session) | Designed, not yet built | Slice 1b |
| Catalog-tier resolution function + derived-access audit marker (real ACR claims) | Not designed in detail | Slice 2 |
| Lounge route gate (16+ step-up) | Not started | Slice 2a |
| Community content behind the Lounge gate | Not started | Slice 2b |
| Vault route gate (18+ step-up) | Not started | Slice 3a |
| MCP server, Resource Server registration, tool implementations | Mechanism designed (Slice 1a), not built | Slice 3c |
| MCP server's network boundary relative to `lib/store` (in-process vs. networked) | Open — expected-eventual direction stated (Principle 6), exact timing not decided | Confirmed at start of Slice 3c |

See `docs/buildPlan.md` for authoritative slice sequencing and definitions of done; this table is a cross-slice summary, not a replacement for it.

## Decision Log

- 2026-09-15 — `lib/store` module boundary adopted (plain TS modules, no framework imports) so both web and future MCP callers share one implementation. (Slice 1a)
- 2026-09-15 — Catalog filtering moved from a caller-trusted `maxTier` integer to a module-resolved `VerificationContext`. (Slice 1a)
- 2026-09-15 — Checkout unified into a single shared operation rather than divergent web/MCP paths. (Slice 1a)
- 2026-09-15 — MCP authentication mechanism fixed as Auth0 Resource Server + OAuth 2.1/PKCE (real user), explicitly rejecting client-credentials/M2M. (Slice 1a)
- 2026-09-15 — Verification-claim hierarchy adopted (`18plus_verified` ⇒ `16plus_verified` ⇒ `16plus_estimated`, one-directional), confirmed compliant by `osa-compliance-specialist` against s 63C/63D/63DB/63F. (Slice 1a)
- 2026-09-15 — Catalog items labeled with literal minimum-claim names (`minVerification`), secure-by-default fallback to `18plus_verified` on missing/unrecognized label. (Slice 1a)
- 2026-09-15 — Carts/orders tracked per-`userId`, not per-session, append-only, to enable cross-channel continuity. (Slice 1a)
- 2026-09-15 — MCP server's eventual network boundary relative to `lib/store` reframed from hypothetical to expected; Token Exchange/On-Behalf-Of named as the mechanism for that boundary, not client-credentials. (Slice 1a)
- 2026-09-16 — Anonymous localStorage cart (web-only, pre-login) added as a staging mechanism that merges into per-user server cart on login; shared server-side cart remains `userId`-keyed, unchanged. (Slice 1.5)
- 2026-09-16 — Post-login `returnTo` pattern established as durable: all sign-in entry points must pass `returnTo` to `/auth/login` to return the user to their originating page after authentication. (Slice 1.5)
