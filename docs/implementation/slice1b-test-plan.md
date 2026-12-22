# Slice 1b Test Plan

**Owner:** `testing-strategist`. **Scope:** TDD test plan and completeness gating for Slice 1b. **Must NOT contain:** implementation code, design rationale (see `docs/implementation/slice1a-design-note.md`), or architectural principles (see `docs/solutionArchitecture.md`) — this document states what must be tested and at what level, not why the system is shaped this way or how to write the tests.

## Purpose

This is the test plan `storefront-engineer` and `auth0-specialist` build test-first against for Slice 1b (catalog browsing, persistent per-user cart, Auth0 login/sign-up gating checkout, mock checkout). Per the `testing-strategist` role definition, happy-path-only coverage is not acceptable — every area below states both the success path and the failure/edge path explicitly, including the two documented gaps carried forward from `docs/implementation/slice1a-design-note.md` (idempotency, restart durability).

---

## 1. `catalog.ts`

**Level:** Primarily unit (pure module, no framework deps per Principle 1 in `docs/solutionArchitecture.md`). The reload HTTP endpoint is integration-level (see Area 5).

- [ ] `listCatalogItems({})` (empty `VerificationContext`, the only value Slice 1b ever constructs) returns only items with no `minVerification` label or an explicit Tier-0 label — never items labeled `16plus_estimated`, `16plus_verified`, or `18plus_verified`. **(happy path / defense-in-depth backstop — test this now even though Slice 1b has no real claims yet.)**
- [ ] `searchCatalog(query, {})` applies the same Tier-0-only filter as `listCatalogItems` — a search query must not be a bypass route around tier filtering.
- [ ] An item with a missing `minVerification` field is excluded from `listCatalogItems({})` results if the secure-by-default convention treats "missing" as requiring `18plus_verified` — assert the concrete authored convention (explicit Tier-0 marker vs. omission) that `storefront-engineer`/`pokemon-anime-content-specialist` agree on, so "explicitly Tier 0" and "forgot to label it" are distinguishable in test, not just in prose.
- [ ] An item with an unrecognized/malformed `minVerification` string (e.g. a typo like `"18plus_verifed"`) is treated as requiring `18plus_verified` and is excluded from an empty-context query — secure-by-default fallback, failure path.
- [ ] `getCatalogItem(id)` for a nonexistent id returns a well-defined not-found result (`undefined`/`null`/thrown error — assert whichever the implementation commits to) rather than throwing an unhandled exception.
- [ ] **JSON loading:** on first access, `catalog.ts` reads `catalog.json` once and caches it in memory — assert a second call does not re-read the file (e.g. via a spy/mock on the fs read, or an observable side effect count).
- [ ] **JSON loading failure path:** if `catalog.json` is malformed (invalid JSON) or missing at load time, `catalog.ts` fails in a defined, observable way (thrown error with a clear message, or a defined empty-catalog fallback — assert whichever is chosen) rather than crashing the process with an unhandled parse exception or silently returning `undefined` from every query.
- [ ] **`reloadCatalog()` unit test:** calling `reloadCatalog()` after the in-memory cache has been populated re-reads the file and replaces the cached data — assert a test that edits the underlying data (or mocks the fs read to return different content) between two queries and confirms the second query after `reloadCatalog()` reflects the change, while a query *without* calling `reloadCatalog()` first still reflects the old cached data (proves caching is real, not accidentally always-fresh).
- [ ] **`reloadCatalog()` malformed-file failure path:** if `reloadCatalog()` is called while the underlying `catalog.json` is currently malformed, the module does not silently discard the previously-good cached catalog — assert the defined behavior (reject the reload and keep serving the last-good cache, or fail loudly) rather than leaving the module in an unspecified state.

---

## 2. `carts.ts`

**Level:** Unit (pure module, in-memory `Map`, no framework deps).

- [ ] `addToCart(userId, item)` on an empty cart creates a cart containing exactly that item. **(happy path)**
- [ ] `addToCart(userId, item)` called a second time with a *different* item appends to the existing cart — the first item is still present alongside the second (append, never overwrite).
- [ ] `getCart(userId)` for a user who has never had `addToCart` called returns an empty cart (not an error, not `undefined`) — failure/edge path for "no cart yet."
- [ ] **Per-user isolation:** `addToCart(userA, item)` followed by `getCart(userB)` returns an empty cart for user B — user A's addition must never appear in user B's cart. Assert this with two distinct userIds in the same test, not two separate tests that could pass independently while still sharing state.
- [ ] **Per-user isolation, both directions:** after both `addToCart(userA, itemX)` and `addToCart(userB, itemY)`, `getCart(userA)` contains only `itemX` and `getCart(userB)` contains only `itemY` — confirms isolation isn't a one-way accident of insertion order.
- [ ] `clearCart(userId)` empties that user's cart; a subsequent `getCart(userId)` returns empty.
- [ ] `clearCart(userId)` on a user with no existing cart entry does not throw — clearing an already-empty/nonexistent cart is a no-op, not an error.
- [ ] `clearCart(userA)` does not affect `getCart(userB)`'s contents — clearing is also per-user-isolated.
- [ ] **Documented-gap test case (idempotency):** calling `addToCart(userId, item)` twice in rapid succession with the *same* item (e.g. a double-click on "add to cart") is asserted to produce whatever the current behavior actually is — most likely two entries for the same item in the cart, i.e. it double-adds. This test exists specifically to document the gap explicitly (per `docs/implementation/slice1a-design-note.md` Determined-Later Item #4 and the buildPlan.md Definition of Done), not to enforce idempotency. The test's assertion and a comment/name (e.g. `it('documents that duplicate rapid addToCart calls are NOT deduplicated (known gap, see slice1a-design-note.md)')`) must make clear this is intentionally documenting current (imperfect) behavior, not a spec for future protection — if `storefront-engineer` later adds a partial mitigation, this test should be updated to match the new intended behavior, not deleted.

---

## 3. `orders.ts#createOrder`

**Level:** Unit for the module itself (mocking/using `carts.ts` directly, no framework deps); integration-level coverage is folded into Area 5 for the checkout route.

- [ ] `createOrder(userId)` against a cart with one or more items returns an order record derived from those items (assert the order's line items match what was in the cart). **(happy path)**
- [ ] `createOrder(userId)` clears the user's cart as a side effect — assert `getCart(userId)` is empty immediately after a successful `createOrder` call.
- [ ] `createOrder(userId)` against an **empty cart** — assert the defined behavior explicitly: does it throw/reject, or return an order with zero items? Whichever `storefront-engineer` chooses, this must be an asserted, intentional behavior, not undefined. **(failure/edge path — this is the "cheap partial mitigation" the design note flags as optional; even if the mitigation is not implemented, the current behavior for an empty cart must still be tested and documented.)**
- [ ] `createOrder(userId)` for a `userId` with no prior cart activity at all (never called `addToCart`) behaves identically to the empty-cart case above — assert this rather than assuming it's covered by the empty-cart test alone (a `Map.get` returning `undefined` vs. `[]` can diverge in behavior).
- [ ] Calling `createOrder(userId)` twice back-to-back for the same user, where the first call already cleared the cart — assert the second call's behavior matches whatever the empty-cart behavior is (this is the read-then-clear race's simplest observable symptom in a single-threaded test; it does not test true concurrency, but it documents the sequential case as a baseline before any concurrency-specific test is attempted).
- [ ] `createOrder(userA)` does not read or clear `userB`'s cart — per-user isolation carried through from `carts.ts`.

---

## 4. Auth0 login/sign-up

**Implemented as: a browser-driven (Playwright) real-login integration suite, backed by one dedicated, stable Auth0 test-user fixture — not mocked, and not a per-run throwaway account.**

Decided against the actual implementation (`storefront/lib/auth0.ts`, `storefront/lib/auth/session.ts#resolveUserId`, `storefront/proxy.ts`): the Auth0 client (`auth0Tenant/clients/Kitsune Storefront.json`) is a Regular Web App with `grant_types: ["authorization_code", "refresh_token"]` only — no password/ROPC grant is enabled, so there is no API-level shortcut around the hosted Universal Login redirect. Exercising a real login therefore requires an actual browser round-trip through Auth0's hosted UI; mocking `resolveUserId()` (as Area 5 does) would prove the storefront's own session-resolution code but would not exercise the SDK's callback/cookie exchange or the tenant's connection config at all, which is the actual thing Area 4 needs to prove.

Fixture decision (coordinated with `auth0-specialist`, see gating verdict below): one dedicated, clearly-labeled test account in the `Username-Password-Authentication` connection, credentials held in a test-only env var (never committed), reused stably across test runs rather than created/destroyed per run — avoids tenant churn/permanent-throwaway-account proliferation in a demo tenant while still exercising the real flow.

- [ ] **(happy path)** Playwright drives a login as the fixture test user through Universal Login; after the callback completes, the storefront resolves a non-empty `userId` (asserted via a page/route that surfaces or depends on `resolveUserId()`, e.g. successfully adding to cart or checking out).
- [ ] Logging in as the same fixture user a second time (e.g. a fresh browser context/session) resolves to the *same* `userId` as the first login — not a new/different identifier per login.
- [ ] **Checkout blocked while unauthenticated (failure path):** with no session/cookie present, hitting the checkout route is rejected — asserted at the route level already in Area 5's checkout tests (401, `resolveUserId()` returning `null`); Area 4 does not duplicate this with a browser flow, since Area 5's mock-based coverage is sufficient for "no session present" and a browser test adds no additional confidence here.
- [ ] Add-to-cart and view-cart while unauthenticated: also covered at the Area 5 route level (401 from `resolveUserId()` returning `null` in `storefront/app/api/cart/route.ts`'s `GET`/`POST`) — no separate browser-level test needed.
- [ ] **Identity consistency across connections:** out of scope for Slice 1b as built — only one connection (`Username-Password-Authentication`) is enabled (confirmed in `storefront/lib/auth/session.ts`'s header comment and the client config), so there is no second connection to test consistency against yet. Retest when a second connection is enabled in a later slice.
- [ ] A session's resolved `userId` is an exact, case-sensitive match against the Auth0 `sub` claim — verified directly by `resolveUserId()`'s implementation (`session?.user?.sub`, returned unmodified) plus the Playwright happy-path assertion above; no separate test needed beyond confirming the string isn't reformatted anywhere on the way to `lib/store`.

**Status: fixture provisioned, test itself not yet written.** The human created the fixture user directly in the tenant (email `slice1b-test-user@kitsunekollectables-test.example`, connection `Username-Password-Authentication`, `sub` = `auth0|6aa934f7e5ad1b671469d84a`), after `auth0-specialist`'s own attempt to provision it via the Management API was correctly blocked by permission gating. Credentials live in `storefront/.env.test.local` as `E2E_AUTH0_TEST_EMAIL` / `E2E_AUTH0_TEST_PASSWORD` (confirmed gitignored, never committed). What remains: `storefront-engineer` adding Playwright as a dev dependency and writing the checklist above against this fixture. See "Gating verdict" for what this blocks.

---

## 5. API route integration (catalog, cart, checkout)

**Implemented as: Node's built-in `node:test` module-mocking (`mock.module`, via the `--experimental-test-module-mocks` flag) to stub `resolveUserId()` at the `lib/auth/session.ts` seam, with routes exercised directly (no HTTP server, no real Auth0 round-trip) via their exported `GET`/`POST` handlers.**

This boundary is correct for what Area 5 needs to prove: every route (`storefront/app/api/catalog/route.ts`, `[id]/route.ts`, `reload/route.ts`, `storefront/app/api/cart/route.ts`, `storefront/app/api/checkout/route.ts`) already isolates "who is the caller" behind `resolveUserId()`/`buildVerificationContext()`, and each route's own defense-in-depth logic (rejecting client-supplied cart payloads, ignoring tier query params, the ID-only-cart-bypass rejection, 401-on-null-userId) is independent of *how* `resolveUserId()` got its answer. Mocking it here tests the route's own logic without needing a live Auth0 tenant per test run; the real SDK↔cookie↔callback mechanics are Area 4's job, not this one's.

**Catalog route(s):**
- [ ] `GET` catalog listing/search route, called with no session/unauthenticated, returns only Tier-0 items — same assertion as the `catalog.ts` unit test, but now proving the *route* actually constructs an empty `VerificationContext` and passes it through rather than trusting a client-supplied filter parameter. **(happy path + backstop)**
- [ ] The catalog route ignores/rejects any client-supplied tier/verification parameter in the query string or body (e.g. `?maxTier=2` or `?minVerification=18plus_verified`) — assert that supplying such a parameter has **no effect** on the returned items, i.e. the route never constructs its `VerificationContext` from anything the caller sent. **(failure/adversarial path — this is the specific defense-in-depth check the design note calls out: "a caller cannot request everything by passing a large number.")**
- [ ] **Reload endpoint, happy path:** with the non-production gate satisfied (and shared-secret header if configured), calling the reload endpoint after `catalog.json` changes on disk causes a subsequent catalog query to reflect the change without a server restart.
- [ ] **Reload endpoint, production gate:** calling the reload endpoint with `NODE_ENV === 'production'` returns 404 (per the design note's explicit gating requirement) — assert this rather than assuming the gate exists.
- [ ] **Reload endpoint, shared-secret failure path:** if a shared-secret header is configured, calling the reload endpoint with a missing or wrong secret is rejected (401/403) and does **not** reload the catalog.
- [ ] **Reload endpoint, malformed-JSON failure path:** triggering reload while `catalog.json` on disk is currently malformed results in a defined error response, and a subsequent normal catalog query still serves the last-known-good cached data rather than being left broken — same behavior as the `catalog.ts` unit-level malformed-reload test, asserted again at the HTTP layer since that's the layer a demo/operator actually interacts with.

**Cart route(s):**
- [ ] Add-to-cart route, called with a valid session and an item obtained via a prior catalog query response, succeeds and the item appears in a subsequent get-cart call for that user. **(happy path)**
- [ ] **No ID-only bypass (structural defense-in-depth check):** assert there is no add-to-cart request shape that succeeds by supplying only an item ID without that ID having been resolved through a `VerificationContext`-filtered catalog lookup in the same request — i.e., attempt to add an item ID that exists in `catalog.json` but is above what an empty `VerificationContext` would return (label it Tier 1/2 for this test even though Slice 1b content is meant to be all Tier 0), and assert the add-to-cart route rejects it. This directly tests solutionArchitecture.md Principle 5 ("there is no route that adds an item to a cart by ID alone").
- [ ] Add-to-cart route called while unauthenticated is rejected and does not mutate any cart.
- [ ] Get-cart route only ever returns the calling session's own `userId`'s cart — assert a route-level test (not just the `carts.ts` unit test) that a request authenticated as user A cannot retrieve user B's cart by any request parameter (e.g. a `userId` query param, if one naively existed) — the route must derive `userId` solely from the session, never from client input.

**Checkout route:**
- [ ] Checkout route, called with a valid session and a non-empty cart, calls `createOrder(userId)` and returns a success response with order details. **(happy path)**
- [ ] Checkout route called while unauthenticated is rejected before any interaction with `orders.ts`/`carts.ts` (duplicate of the Auth0 area's assertion, but confirmed at the actual route wiring, since that's where a missing check would really manifest).
- [ ] Checkout route called with a valid session but an empty cart surfaces whatever `createOrder`'s defined empty-cart behavior is (see Area 3) as a sensible HTTP response (e.g. 400 with a clear message) rather than a 500 or a silently "successful" empty order, unless an empty successful order is the deliberately chosen behavior — assert the decided behavior explicitly.
- [ ] Checkout route does not accept or trust a client-supplied cart/line-items payload — it must derive the order solely from the server-side persisted cart via `getCart(userId)`/`createOrder(userId)`, never from a request body cart array (matches the `orders.ts#createOrder(userId)` signature decision in the design note — a route that still accepts a `cartItems` body param and uses it would be a regression to the rejected original draft signature). Confirmed already true of `storefront/app/api/checkout/route.ts` by inspection (`POST()` takes no request body at all) — the test still asserts this behaviorally (POST with a body containing a `cartItems` array is ignored, order reflects only the server-side cart), not just by reading the source.

**Status: done.** `storefront-engineer` wrote 17 integration tests using exactly this `mock.module` approach: `storefront/app/api/catalog/route.test.ts`, `storefront/app/api/catalog/reload/route.test.ts`, `storefront/app/api/cart/route.test.ts`, `storefront/app/api/checkout/route.test.ts`. Confirmed directly (not taken on report): read all four test files and ran `npm test` in `storefront/` — 44/44 passing (27 from Areas 1-3 plus these 17). Coverage checked against every bullet above: Tier-0-only backstop and adversarial tier-param rejection (catalog), all four reload paths (happy/production-gate/secret/malformed-JSON), cart add/get happy path plus per-user isolation and the ID-only-bypass structural check (including a variant for a nonexistent id), and checkout's happy path, empty-cart 400, unauthenticated-401, and client-cart-payload-ignored cases. No gaps found against this plan's checklist.

---

## Gating verdict

**Slice 1b is not yet test-complete. Exactly one item remains: Area 4's Playwright test itself.**

**Done, confirmed directly (not taken on report):**
- Areas 1-3 (`catalog.ts`, `carts.ts`, `orders.ts`) — 27 unit tests, passing.
- Area 5 (API route integration) — 17 tests across `storefront/app/api/{catalog,catalog/reload,cart,checkout}/route.test.ts`, using the `mock.module` approach specified above, passing. Coverage checked bullet-by-bullet against this plan's Area 5 checklist — no gaps.
- Ran `npm test` in `storefront/` myself: **44/44 passing.** `tsc`/`eslint`/`next build` clean (per earlier report, unchanged since).

- **Area 4 (real Auth0 login integration, Playwright)** — 3 tests in `storefront/e2e/auth-login.spec.ts` (`storefront/playwright.config.ts`, `npm run test:e2e`), covering exactly the three scoped scenarios: Universal Login happy path resolving a non-empty `sub` via `/auth/profile`; a real logged-in session successfully adding to cart end-to-end; two fresh-browser-context logins resolving to the same `sub`. Correctly does not duplicate Area 5's unauthenticated-checkout/cart cases, and correctly skips identity-consistency-across-connections (out of scope — only one Auth0 connection is enabled in Slice 1b). Ran `npm run test:e2e` myself: **3/3 passing.**

  A tenant-level blocker surfaced and was resolved along the way, recorded here for the historical record: a pre-existing, out-of-scope Post-Login Action on the shared demo tenant (not tracked in this repo's `auth0Tenant/actions/`, which is empty) was routing every login through a Persona identity-verification inquiry, unrelated to any Slice 1b work and inconsistent with `docs/buildPlan.md`'s Slice 1b scope (no Persona until Slice 2+). Neither `storefront-engineer` nor I attempted to touch shared tenant config to work around it; the human removed the action directly. No Slice 1b test code needed to change once that was done.

**Final verdict: Slice 1b is test-complete.** All 47 tests (44 `node:test` unit/integration + 3 Playwright e2e) pass, independently verified by `testing-strategist` by reading every test file listed above and re-running both suites (`npm test`, `npm run test:e2e`) directly — not taken on report. `tsc`/`eslint`/`next build` remain clean. Every checklist item across Areas 1-5 in this plan has corresponding, passing test coverage, including both required documented-gap tests (Area 2's idempotency-gap test, Area 3's empty-cart/race baseline) and every adversarial/defense-in-depth case in Area 5. The Slice 1b Definition of Done item "Testing Strategist's test plan is satisfied" is **met**. No further testing work is required for Slice 1b; any future rework (e.g. a partial idempotency mitigation, or extending `buildVerificationContext()` in Slice 2) should update the relevant test(s) in place rather than leave this verdict stale.
