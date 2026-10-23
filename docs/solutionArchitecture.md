# Solution Architecture

**Owner:** `solution-architect`. **Scope:** the current durable, cross-slice architecture — states what the architecture is, concisely, plus a terse decision log. **Must NOT contain:** the reasoning behind a decision, tradeoff discussion, or conversation history — each principle below links to the slice design note (e.g. `docs/slice1a-design-note.md`) that produced it; read there for *why*, not here.

## Component Architecture

The statutory/component model (3-tier access, OSA classification per tier, and the integration diagram covering the Next.js app, Auth0 tenant, Persona/ConnectID, and the MCP server) is in `docs/KitsuneKollective_PRD.md` §§1–3. PRD §§4.2 and 5 are not current for token claims, stored verification state, or the step-up trigger; Principles 4, 8 and 9 below govern. The PRD's direct redirect to the Persona Hosted UI is superseded by the Action-created inquiry and Persona's `auth0-verify` endpoint ([`slice2a-design-note.md` § Decisions → 2](slice2a-design-note.md#2-step-up-flow-action-orchestrated-website-decides-from-token-claims)).

The diagram below shows how a caller's identity and authorization context pass down to the shared domain logic across both the browser and MCP entry points.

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

These are durable, cross-slice rules, each stated as current truth; the originating slice's design note holds the reasoning.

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

The four OSA levels (`16plus_estimated`, `16plus_verified`, `18plus_estimated`, `18plus_verified`; the estimated/verified split at each threshold is derived from the provider's verification type: selfie yields estimated, ConnectID yields verified, observed on the 16+ template and assumption-based for 18+; government ID is offered but yields a level only once its age result has been observed; until then it is not accepted) are stored as the fact actually verified, never implied: `app_metadata.osa.verifications[]` is an append-only (when a level is not already present), minimal audit record of `{ level, provider, method, template_id, inquiry_id, verification_types, verified_at }` — no PII, no raw provider response, no flat booleans. A sibling `app_metadata.osa.last_attempts` (one overwritten entry per threshold: outcome, inquiry ID, template ID, time; no age data) exists solely to route the unverified user experience and never gates or blocks anything.

**Access resolution** is a one-directional, two-axis hierarchy (assurance `estimated` < `verified`, crossed with threshold `16` < `18`) applied **at token-mint time only**: a held level `(t, a)` satisfies `(t', a')` iff `t' <= t` and `a' <= a`, never the reverse. So `16plus_verified` satisfies `16plus_estimated`; `18plus_estimated` satisfies `16plus_estimated` only (never `16plus_verified`); `18plus_verified` satisfies all four. `16plus_verified` and `18plus_estimated` are incomparable, so no "highest held level" exists. The minted `osa/claims` object always carries all four booleans, equal to the union of the downward closures of every stored entry. Consumers check only the token claim for the level they need, with no fallback lookup of another level.

Any content or feature gated by these claims uses a minimum-required-claim label (the literal claim name, e.g. `minVerification: '18plus_verified'`); a missing or unrecognized label defaults to the most restrictive claim (`18plus_verified`) — secure-by-default.

*Decided in: [`slice1a-design-note.md` § Decisions → Catalog data](slice1a-design-note.md#decisions) (the hierarchy/labeling rules) and [§ Challenges & Assessment](slice1a-design-note.md#challenges--assessment) (the `osa-compliance-specialist` statutory verdict and its one-directionality condition); storage and mint-time derivation: [`slice2a-design-note.md` § Decisions → 1](slice2a-design-note.md#1-verification-model-stored-record-and-token-contract).*

### 5. Defense-in-depth, applied at each real gate

Callers never pass a trusted tier/scope value directly — every layer that grants access constructs its own `VerificationContext` from claims it actually holds and hands that context, not a derived number, to the shared domain logic, which alone resolves what it unlocks (Principle 4). Nothing may be added to a user's cart without first passing a `VerificationContext`-filtered catalog query — there is no route that adds an item to a cart by ID alone.

*Decided in: [`slice1a-design-note.md` § Decisions → Catalog data](slice1a-design-note.md#decisions) ("View and purchase share one gate") and [§ Challenges & Assessment](slice1a-design-note.md#challenges--assessment).*

### 6. Post-login return-to-origin

Any UI entry point that initiates a sign-in flow (currently `AccountDropdown.tsx`, `AddToCartButton.tsx`, `CatalogCard.tsx`, `PaymentView.tsx`; more will be added in Slices 2–3 for gating additional features) must pass `returnTo={encodeURIComponent(window.location.pathname)}` as a query parameter to the `/auth/login` route. After successful authentication, the Auth0 SDK redirects the user to the originating page rather than a fixed landing page. This preserves UX continuity (e.g., clicking "Sign in" from a catalog item returns you to that item, not to home) and applies uniformly across all sign-in entry points.

*Decided in: [`slice1_5-notes.md` § Decision 3](slice1_5-notes.md#decision-3-cart-before-login--post-login-redirect) (mechanism verification and implementation pattern).*

### 7. Expected eventual network boundary for the MCP server, and the On-Behalf-Of (OBO) design for reaching it

`lib/store`'s plain-module design (Principle 1) supports being called either in-process or through a future thin network/API layer without rework. The current expectation is that a real deployment eventually runs the MCP server in a different network boundary from the storefront; when that hop is introduced, the required mechanism is **RFC 8693 Token Exchange / On-Behalf-Of (OBO)** — never client-credentials/M2M, per Principle 2. This is Slice 3c's mechanism (not yet built); the following is the current plan for it, not an implemented state.

**Runtime sequence (AI agent, via MCP, acting on behalf of a logged-in customer):**

1. The AI agent, as its own OAuth client, takes the user through the same OAuth 2.1 authorization-code-with-PKCE login against Auth0 Universal Login already established for MCP by Principle 2 — requesting the MCP Resource Server's audience. The user authenticates/consents in-browser once. Auth0 issues **Token A**: `sub` = the real customer, `aud` = the MCP Resource Server identifier, carrying the same `osa/*` namespaced claims (Principle 8) that every audience token gets at Post-Login issuance time.
2. The AI agent calls an MCP tool, presenting Token A as its bearer token.
3. The MCP server validates Token A (signature, `aud`, expiry) — this alone is enough for tool logic that only needs to know who the user is and what they're assured for.
4. When a tool call needs to act against a *downstream* API boundary the MCP server does not itself own (the Community API, the Vault API, or a future storefront-specific API), the MCP server — not the AI agent, and not the main storefront app — performs the OBO exchange directly against Auth0: `POST /oauth/token`, `grant_type=urn:ietf:params:oauth:grant-type:token-exchange`, `subject_token` = Token A, `subject_token_type`/`requested_token_type` = `urn:ietf:params:oauth:token-type:access_token`, `audience` = the downstream API's identifier, authenticating as its own Custom API Client (see registration below).
5. Auth0 returns **Token B**: same `sub` (the customer never changes), `aud` = the downstream API, and an `act` claim identifying the MCP server as the actor who performed the exchange (nested one level deeper if a further hop occurs). Token B's namespaced `osa/*` claims must also be present so the downstream boundary can build the same `VerificationContext` (Principle 5) it would from any other caller — **this is currently unverified against real Auth0 behavior** (see Open Item below) and must be confirmed with dashboard/API testing before Slice 3c implementation, not assumed.
6. The MCP server calls the downstream API/`lib/store` operation using Token B.

**What must be registered in the Auth0 tenant for this (Slice 3c):**
- The MCP server keeps its own Resource Server/API and audience, unchanged from the original statement of this principle.
- A **Custom API Client** (`app_type: resource_server`) is registered and linked to the MCP server's own resource server — this is the client that performs the exchange in step 4. Its `resource_server_identifier` must be set to the **MCP server's own audience** (the `aud` already present on Token A, the *incoming* token being exchanged) — never the downstream audience being requested. Getting this backwards is the exact failure mode documented in a third-party writeup of this feature (a `resource_server_identifier` pointed at the wrong resource server silently makes every exchange attempt fail, because Auth0 uses this field to validate the incoming subject token before it will consider the exchange at all): see the [decision log entry below](#decision-log) for the source.
- The On-Behalf-Of Token Exchange grant type must be enabled on that Custom API Client.
- A **Client Grant** (user-delegated access, `subject_type: user`) connects that Custom API Client to each downstream API (Community, Vault, and any future storefront-specific API) with the scopes the MCP server is allowed to request on a user's behalf.
- Consent-skipping should be configured for this first-party Custom API Client on each downstream API, since the OBO exchange has no interactive step to satisfy a consent prompt.

**Ownership of the OBO client:** the OBO-enabled Custom API Client is tied to the MCP server's resource server (the one that issued the *subject* token), not the main storefront app's. The storefront needs no audience/resource-server boundary for this (Principle 8); it would need one only if the MCP server must reach a storefront-only API as a distinct downstream audience, an independent, optional decision. The MCP server calls Auth0's `/oauth/token` endpoint directly to perform the exchange; the main app is not an intermediary.

**Open item, not yet resolved:** whether Auth0 re-runs the same Post-Login-Action claim-minting logic on the token-exchange grant, or whether a separate Action trigger point specific to token exchange must be configured to mint the `osa/*` claims onto Token B. None of the primary sources consulted for this design (Auth0's OBO docs, the agent-identity-in-tokens doc, or the `/oauth/token` API reference) confirmed this either way. This must be verified against real tenant behavior (or a dedicated Auth0 doc on Actions + token exchange) before Slice 3c is implemented — do not assume it works the same as Post-Login issuance.

*Decided in: [`slice1a-design-note.md` § Decisions → Login / authentication for MCP vs browser](slice1a-design-note.md#login--authentication-for-mcp-vs-browser) and [§ Determined-Later Items #3](slice1a-design-note.md#determined-later-items) (mechanism named); OBO detail checked by `auth0-specialist` against Auth0's OBO documentation (see Decision Log).*

### 8. Resource-server/audience boundary model

Authorization information (OAuth scopes, and the namespaced OSA assurance claims — Principle 4) is carried on **access tokens**, per-audience, from Slice 2a onward — not deferred to a later slice, and not carried on the ID token. Each trust boundary is either its own registered Auth0 API (its own `aud`, its own access token) or explicitly not one. The rule for which is which is a single, uniform test — **is a token going to cross a process/trust boundary to a caller who is not the same first-party app that issued the session?** — not an ad hoc per-component choice:

- **Base storefront access** (browsing, cart, checkout) has no separate resource-server boundary — it is the Next.js app talking to its own routes/session, and no other caller (no separate service, no third party, no MCP tool) ever calls those routes with a bearer token. No `aud` is drawn here. Purchase completion requires authentication but no dedicated permission or scope beyond login; checkout is seamless for logged-in users and redirects to sign-up otherwise. This is the **Backend-for-Frontend (BFF) pattern**, not an inconsistency or a shortcut relative to Community/Vault: Auth0's own architecture guidance for this exact shape (a server-rendered app that is both the OIDC client and the thing the browser talks to) is "SSO for Regular Web Apps" — session/cookie-based, Authorization Code flow, no API/resource-server registration ([Auth0 Docs: SSO for Regular Web Apps](https://auth0.com/docs/get-started/architecture-scenarios/sso-for-regular-web-apps)) — contrasted with Auth0's separate "Server Application + API" scenario, whose stated rationale for introducing a resource server is multiple *heterogeneous* callers needing the same backend (the org's own web app, a third-party app, and a non-interactive cron job in Auth0's own example) plus a need for fine-grained per-endpoint scope checks independent of any one caller ([Auth0 Docs: Server Apps + API](https://auth0.com/docs/get-started/architecture-scenarios/server-application-api/part-1)). The base storefront has neither condition today: exactly one caller (the browser, via the app's own session), and no other client type asking to reach the same routes with a bearer token. Auth0's own BFF write-up makes the same point from the token-handling side: the backend "manages all the tokens" and the browser only ever holds a session cookie, precisely so that access/refresh tokens never have to leave server-side, confidential-client custody ([Auth0 Blog: The Backend for Frontend Pattern (BFF)](https://auth0.com/blog/the-backend-for-frontend-pattern-bff)). RFC 6749 itself frames the access-token/resource-server construct around delegated third-party access — its own illustrative example is a client distinct from the resource owner (a printing service accessing photos on the owner's behalf) obtaining a scoped token *so it doesn't need the owner's credentials* ([RFC 6749 §1](https://www.rfc-editor.org/rfc/rfc6749.html)) — a problem that doesn't arise when the "client" and the "resource server" are the same first-party app validating its own session. Practically, in this stack (`@auth0/nextjs-auth0` v4), forcing bearer-token validation onto the storefront's own SSR routes would mean replacing `auth0.middleware()`'s session-cookie check with per-request JWT/introspection validation on every page load, for a caller (the browser via the app's own session) that already carries exactly the same trust the token would assert — added machinery with no new security boundary behind it.
- **Community** (16+, Part 4A) and **Vault** (18+, Part 9) are separate audiences from each other, not shared-audience/different-scopes — different statutory bases and assurance tiers warrant independent `aud` boundaries so a token scoped to one cannot be replayed against the other's API even in error. Each is registered because each is a genuine second caller relationship in the OAuth sense as soon as the MCP server's OBO exchange (Principle 7) can request a downstream token for it — the same test as above, just already triggered for these two.
- **MCP server** is its own Auth0 Resource Server/API with its own audience (Principle 7). It does not "target" Community's or Vault's audience directly — an AI agent authenticates against the MCP audience only; the MCP server itself performs an OBO token exchange (Principle 7) to obtain a *separate* token audienced for whichever downstream API (Community, Vault, future storefront-specific) a given tool call needs. So the MCP audience and any downstream audience are always distinct, by construction of the OBO mechanism, not a case-by-case choice.
- **Future storefront-specific API (not yet registered):** if/when the MCP server (Slice 3c) needs to act on a storefront-only capability (e.g. cart/checkout) on a user's behalf, *that* is the moment the same test above is triggered for the storefront — a second, non-first-party-session caller now needs bearer-token access to storefront capability — and a "Storefront API" resource server/audience is registered at that point, consistent with how Community and Vault were each registered, not as a new pattern. It is not registered speculatively: the app's own SSR routes stay session-based regardless, so an early audience would be unused. See the Decision Log.
- Auth0 does not issue one access token valid across multiple audiences — the pattern is one access token per audience, requested per-API-call. A client that touches more than one boundary (e.g. the storefront calling both Community and Vault) acquires more than one token behind the scenes; this complexity cost is accepted.
- The token carries only what the web app uses to gate: the namespaced `osa/claims` and the routing-only `osa/last_attempt` (method, provider and identifiers stay in `app_metadata`). They are minted from `app_metadata.osa` onto whichever audience's access token is being issued at Post-Login time. Separately, the Action sets one display-only ID-token claim, `osa/record` (at most 8 records of `level`, `method`, `provider`, `verification_types`, `verified_at`, `inquiry_id`), which a `beforeSessionSaved` hook keeps in `session.user` (default filtered claims plus only this claim). Because the SDK profile route and `useUser()` serve `session.user` to the browser, these six fields, including `inquiry_id` and `verification_types`, are browser-visible on ordinary page loads (owner-accepted concept/demo exposure; no age, no `template_id`); no gate reads the claim. A user who does not hold the required level still receives the audience token, with the gated scope withheld and the claims false, so the resource denies. Each resource checks `aud` + `scope` + `osa/claims` independently (scope alone never proves verification; `osa/last_attempt` is never a gating input), and one audience's token or claim never satisfies another's resource.

*Decided in: [`slice2a-design-note.md` § Decisions → 6. Resource-server/audience boundary](slice2a-design-note.md#6-resource-serveraudience-boundary-and-where-osa-claims-attach); BFF rationale in the Decision Log.*

### 9. Step-up age verification is Action-orchestrated; resources decide from token claims

A resource (website page guard now; APIs and the MCP server later) decides whether verification is needed by reading the audience-specific access-token claims (Principle 8). If the required `osa/claims` entry is missing or false (treated identically), it shows an informed-consent page (user click required, never an auto-redirect; a distinct non-punitive page when `osa/last_attempt` reports a not-of-age outcome) and then sends the user through the Auth0 SDK's `/auth/login` with that level's `audience` and gated `scope`. A standard login is audience-less (`offline_access` only) and never starts an inquiry; every audience token is acquired lazily via the MRRT refresh exchange with a non-gated status scope plus the gated scopes, and the Action grants or withholds the gated scope from `app_metadata`, so returning users who hold the level pass with no consent page or redirect. The Auth0 Post-Login Action, using Action API objects, does all of: the scope/audience trigger, the Persona hand-off (creating the inquiry via the Persona API with `reference-id` = the user id, recording its ID in Auth0 transaction metadata, and redirecting to Persona's Auth0 endpoint, only when a gated scope is requested on an interactive login for a level the user does not hold and `api.redirect.canRedirect()` is true; failure to create the inquiry fails closed), `/continue` handling (the inquiry ID is read only from transaction metadata, never from the returning query string), server-side inquiry validation, the `app_metadata` write, and claim minting; on a refresh exchange it never redirects. Its only direct REST calls are to the Persona API. The Persona return leg involves no storefront route or forwarding page. The level is computed only from the provider inquiry fetched server-side by the Action (status, `reference-id` equal to the user id, template for the attempted threshold, and Persona's yes/no age answer for the verification type; a method-agnostic rule: any verification carrying an affirmative age result yields a level, and a type with no observed age-result location yields none), never from URL parameters; the inquiry the Action creates must carry `reference-id` = the user id, and the Action extracts an allowlist only and never persists or logs the raw provider response. No resource holds a provider API key, a return route, or a Management API write client; no other component writes `app_metadata.osa`. Verification is configured per age threshold (audience, scopes, provider template secret) so adding a threshold is a configuration-only change. The step-up trigger is the requested scope/audience, never `acr_values`.

Known, accepted demo-scope gaps (no expiry, no withdrawal mechanism, token-signature verification for bearer-accepting endpoints deferred, centralised authorization/FGA deferred so each resource enforces independently) are recorded in `slice2a-design-note.md` Acceptance Criteria F; signature verification becomes mandatory before any API or MCP endpoint accepts a bearer token.

*Decided in: [`slice2a-design-note.md` § Decisions → 2, 3](slice2a-design-note.md#2-step-up-flow-action-orchestrated-website-decides-from-token-claims).*

### 10. Privacy: yes/no only, never an actual age

The service exists to preserve privacy: it answers only "is this user over 16/18, yes or no". No component (Action, website, MCP server, logs, tokens, `app_metadata`) reads, derives, computes, stores or logs a user's actual age, date of birth or age band, not even transiently in memory. The only age input the Action may consume is a yes/no answer the provider has already produced: a named check whose status is `passed`, or a boolean inquiry field. Provider fields that carry an estimated age or a birthdate are never read.

*Decided in: [`slice2a-design-note.md` § Decisions → 3](slice2a-design-note.md#3-persona-configuration-per-age-threshold-config-only-extension).*

### 11. Informational views never decide and never cause token side effects

Any UI that displays identity or token facts (the Identity Inspector) is informational only: it is fed by a session-gated BFF route returning a server-side allowlist projection of the cached token claims plus the display-only verification records held in `session.user` (the six-field `osa/record` claim; owner-accepted: `session.user` is also served to the browser by the SDK profile route, so these fields, including `inquiry_id` and `verification_types`, are not delivered only through the click-only projection) (no token strings or signatures, refresh or ID tokens, `sub`, email, provider inquiry or template IDs, or anything age-related), plus one documented exception to the projection: a separate session-gated endpoint returns the decoded payload (never a token string, header or signature) of the two audience access tokens, fetched only on an explicit click and never logged or stored client-side, so no token string ever reaches the browser; it reads only tokens already cached in the session (never calls `getAccessToken`, so it cannot start a refresh exchange, run the Action, or grow the session cookie), sends `no-store`, and returns a bare `401` when unauthenticated. Page guards remain the only deciders (Principle 9).

*Decided in: [`slice2a-design-note.md` § Decisions → 8](slice2a-design-note.md#8-identity-inspector-informational-cached-only-server-projected-token-view).*

### 12. Gated content is read only after the guard passes, and has no public data API

Content behind a gated route (Community posts, Vault products) is loaded by the server component only inside the guard's verified branch, from a server-side file, with no separate data route to guard twice. Gated catalog items are kept out of the public catalog by collection, and purchase of a gated item is re-checked on the server at cart-add and at order creation, never by hiding UI.

*Decided in: [`slice2b-design-note.md`](slice2b-design-note.md) and [`slice3b-design-note.md`](slice3b-design-note.md).*

## Status by Component

| Component | Status | Slice |
|---|---|---|
| 3-tier component architecture, statutory mapping (PRD §1–2) | Designed | N/A (PRD-level) |
| `lib/store` module boundary (`catalog.ts`, `carts.ts`, `orders.ts`) | Designed, not yet built | Slice 1a designed → Slice 1b builds |
| Catalog data + `VerificationContext` filtering, `minVerification` labeling | Designed, not yet built | Slice 1b |
| Per-user cart + checkout (`createOrder(userId)`) | Designed, not yet built | Slice 1b |
| Basic Auth0 login/sign-up (browser, cookie session) | Designed, not yet built | Slice 1b |
| Catalog-tier resolution function + derived-access audit marker (real ACR claims) | Not designed in detail | Slice 2 |
| Lounge route gate (16+ step-up; per-threshold config also covers 18+) | Designed (government-ID acceptance pending observation); Action rework and implementation pending | Slice 2a |
| Community content behind the Lounge gate | Not started | Slice 2b |
| Vault route gate (18+ step-up) | Config in place via Slice 2a; `/vault` remains a placeholder | Slice 3a |
| MCP server, Resource Server registration, tool implementations | Mechanism designed (Slice 1a), not built | Slice 3c |
| MCP server's network boundary relative to `lib/store` (in-process vs. networked) | Open — expected-eventual direction stated (Principle 7), exact timing not decided | Confirmed at start of Slice 3c |
| MCP-to-downstream-API OBO token exchange (Principle 7) | Designed (forward-looking), not yet built; one open item (Action-triggering on token-exchange grant) flagged for dashboard verification | Slice 3c |

See `docs/buildPlan.md` for authoritative slice sequencing and definitions of done; this table is a cross-slice summary, not a replacement for it.

## Decision Log

- 2026-09-15 — `lib/store` module boundary adopted (plain TS modules, no framework imports) so both web and future MCP callers share one implementation. (Slice 1a)
- 2026-09-15 — Catalog filtering moved from a caller-trusted `maxTier` integer to a module-resolved `VerificationContext`. (Slice 1a)
- 2026-09-15 — Checkout unified into a single shared operation rather than divergent web/MCP paths. (Slice 1a)
- 2026-09-15 — MCP authentication mechanism fixed as Auth0 Resource Server + OAuth 2.1/PKCE (real user), explicitly rejecting client-credentials/M2M. (Slice 1a)
- 2026-09-15 — Verification-claim hierarchy adopted (initially a one-directional chain over three levels; refined 2026-10-14), confirmed compliant by `osa-compliance-specialist` against s 63C/63D/63DB/63F. (Slice 1a)
- 2026-09-15 — Catalog items labeled with literal minimum-claim names (`minVerification`), secure-by-default fallback to `18plus_verified` on missing/unrecognized label. (Slice 1a)
- 2026-09-15 — Carts/orders tracked per-`userId`, not per-session, append-only, to enable cross-channel continuity. (Slice 1a)
- 2026-09-15 — MCP server's eventual network boundary relative to `lib/store` reframed from hypothetical to expected; Token Exchange/On-Behalf-Of named as the mechanism for that boundary, not client-credentials. (Slice 1a)
- 2026-09-16 — Anonymous localStorage cart (web-only, pre-login) added as a staging mechanism that merges into per-user server cart on login; shared server-side cart remains `userId`-keyed, unchanged. (Slice 1.5)
- 2026-09-16 — Post-login `returnTo` pattern established as durable: all sign-in entry points must pass `returnTo` to `/auth/login` to return the user to their originating page after authentication. (Slice 1.5)
- 2026-09-21 — Authorization info (scopes + namespaced OSA claims) is carried on access tokens, per-audience, from Slice 2a onward, not on the ID token; resource-server boundaries: none for base storefront access, separate audiences for Community vs. Vault, MCP its own audience (Principle 7). (Slice 2a)
- 2026-09-21 — MCP-to-downstream-API boundary (deferred by Principle 8 to "Slice 3c's RFC 8693 Token Exchange design") resolved as RFC 8693 On-Behalf-Of (OBO) token exchange, performed by the MCP server itself (not the main storefront app) against Auth0's `/oauth/token` endpoint (`grant_type=urn:ietf:params:oauth:grant-type:token-exchange`). Requires a Custom API Client tied to the MCP server's own resource server (`resource_server_identifier` = the MCP audience — the incoming token's `aud` — never the downstream audience) plus a user-delegated Client Grant per downstream API; verified directly against Auth0's OBO docs, the agent-identity-in-tokens doc, the `/oauth/token` API reference, and a third-party account of the `resource_server_identifier`/`aud`-mismatch failure mode. Whether Post-Login-Action claim-minting logic re-runs on the exchanged token (needed to carry `osa/*` claims onto it) is unverified and flagged for dashboard testing before Slice 3c implementation. (Forward-looking design, recorded ahead of Slice 3c per user request)
- 2026-09-21 — Principle 8's mixed session/resource-server model rests on one uniform rule: register an audience the moment a non-first-party-session caller needs bearer-token access to that boundary. Community/Vault/MCP meet it (each has, or via OBO will have, a genuine second caller); the base storefront does not (one caller, the browser via its own session). Basis: RFC 6749 §1 frames resource-server tokens around delegated third-party access; Auth0 distinguishes "SSO for Regular Web Apps" (session/cookie, no API registration) from "Server Application + API" (multiple heterogeneous callers, fine-grained scopes) ([SSO for Regular Web Apps](https://auth0.com/docs/get-started/architecture-scenarios/sso-for-regular-web-apps); [Server Apps + API](https://auth0.com/docs/get-started/architecture-scenarios/server-application-api/part-1)); the BFF pattern keeps tokens server-side ([Auth0 Blog: BFF](https://auth0.com/blog/the-backend-for-frontend-pattern-bff)). A "Storefront API" audience is registered when Slice 3c first needs MCP to reach storefront capability via OBO, using the same test. (Principle 8 carries the reasoning and citations.)
- 2026-10-13 — Slice 2a verification model: Action-orchestrated step-up (resource reads token claims, shows consent page, goes through the SDK `/auth/login` with the level's audience+scope; the Post-Login Action does all Persona/validation/`app_metadata`/minting via Action API objects, calling only the Persona API directly); tenant's built-in Persona connector removed; separate access tokens per audience; per-threshold Persona template secrets; `app_metadata.osa.verifications[]` (facts only) plus routing-only `last_attempts` (no age data); closure derived at mint time only; level computed solely from the server-fetched inquiry; ACR URN namespace `au:osa:2021:part4a|part9`; method claims `selfie` → `amr ["facliv"]`, `government_id` → `osa/ivm ["phy"]`, `connectid` → `osa/ivm ["connectid"]` (unregistered agreed value), all from IETF drafts and provenance only, never gate inputs; non-punitive and neutral unverified pages alongside the informational page; no expiry, withdrawal, retry limit or cooldown, and deferred signature verification accepted for demo scope; FGA deferred. Open items tracked in the slice note. (Slice 2a; reasoning in [`slice2a-design-note.md`](slice2a-design-note.md))
- 2026-10-14 — Slice 2a revision: four levels (estimated/verified at both thresholds, derived from verification type) forming a two-axis hierarchy (`osa/claims` is the union of closures, provenance claims use a total precedence); new ACR `part9:18plus:estimated`; login is audience-less and both audience tokens are acquired lazily via MRRT (non-gated status scope plus gated scopes), so the Action grants or withholds the gated scope for returning users with no consent page or Persona redirect; redirect only when a gated scope is requested on an interactive login for a level not held; scope withholding via `api.transaction.removeTargetScope`; Action is one tested-and-deployed file, `age-verification.js`, with no build step; `/vault` minimum set to `18plus_estimated` (config parameter; `18plus_verified` satisfies it by closure); s 108 adequacy of selfie-only for 18+ remains open. (Slice 2a; reasoning in [`slice2a-design-note.md`](slice2a-design-note.md))
- 2026-10-14 — Privacy principle (Principle 10): only a provider-produced yes/no age answer is ever consumed; no actual age, date of birth or age band is read, derived, stored or logged, even transiently. Age computed from a government-ID birthdate rejected. (Slice 2a; reasoning in [`slice2a-design-note.md`](slice2a-design-note.md))
- 2026-10-21 — Persona hand-off: the Post-Login Action creates the Persona inquiry itself, stores its ID in Auth0 transaction metadata, and redirects to Persona's Auth0-specific endpoint, which resumes Auth0 at `/continue`; the inquiry ID is trusted only from transaction metadata. The endpoint comes from a Persona technical expert, not Persona's public docs; live confirmation pending. (Slice 2a; detail in [`slice2a-design-note.md`](slice2a-design-note.md#2-step-up-flow-action-orchestrated-website-decides-from-token-claims))
- 2026-10-21 — Identity Inspector shows real token facts via a non-dev, session-gated, cached-only `GET /api/identity` with a server-side allowlist projection; it never calls `getAccessToken` and never decides; the dev token-claims route is removed (Principle 11). (Slice 2a; detail in [`slice2a-design-note.md`](slice2a-design-note.md#8-identity-inspector-informational-cached-only-server-projected-token-view))
- 2026-10-22 — Token reduced to gating facts only: the Action mints just `osa/claims` and `osa/last_attempt` (no `osa/acr`, `osa/amr`, `osa/ivm`, `osa/verification`); the inspector's verification records come from a display-only `osa/record` ID-token claim (`level`, `method`, `provider`, `verification_types`, `verified_at`, `inquiry_id`; no `template_id`) kept in `session.user` by a `beforeSessionSaved` hook (owner-accepted: the fields are therefore browser-visible via the SDK profile route), shown in one merged "Verification Records" section, so the inspector stays cached-only with no Management API client; it shows nothing for acr/amr/ivm, and the decoded view is payload only. `oauth-oidc-jwt-specialist` approved with conditions; `osa-compliance-specialist` and `oauth-oidc-jwt-specialist` approved the six-key claim and merged section with conditions (`template_id` and `last_attempt` never in `session.user`; showing identifiers in `/auth/profile` is an owner-accepted departure from earlier minimisation). (Slice 2a; detail in [`slice2a-design-note.md`](slice2a-design-note.md#8-identity-inspector-informational-cached-only-server-projected-token-view))
- 2026-10-22 — Identity Inspector gains a collapsed Decoded Tokens section showing each audience access token decoded (payload only, no header, signature or token string), via a separate `GET /api/identity/tokens`, click-to-reveal, no flag; decoded-for-display without verification is a demo-only accepted risk. The default `GET /api/identity` stays token-free. Compliance and protocol specialists approved with conditions; full payload shown by owner decision, no flag (owner-accepted demo-only risk). (Slice 2a; detail in [`slice2a-design-note.md`](slice2a-design-note.md#8-identity-inspector-informational-cached-only-server-projected-token-view))
