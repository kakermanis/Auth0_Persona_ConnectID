# Test Plan — Slice 2a-ii: `/community` Route Guard

**Owner:** `testing-strategist`. **Scope:** test strategy and coverage for Slice 2a-ii's `/community` route guard and 16+ step-up verification flow (route gate only; community content is Slice 2b's scope). **Rationale:** see `docs/slice2a-design-note.md` Decisions 1–6 and `docs/solutionArchitecture.md` Principles 4, 6, and 8.

This test plan is written against the **agreed design** in `docs/slice2a-design-note.md` (signed off by `solution-architect` and `osa-compliance-specialist`) and defines test boundaries and coverage without writing code. Both `storefront-engineer` (building the guard) and `testing-strategist` (confirming completion) will reference this plan.

---

## Route Guard: Functional Requirements Under Test

The `/community` route (which will host the Lounge behind Slice 2a-ii) must:

1. **Reject unauthenticated access** — redirect to Auth0 login requesting the Community Lounge `audience`/`scope` (`audience=https://api.kitsunekollective.demo/community-lounge&scope=openid profile read:community_lounge write:community_lounge`) — this is the step-up trigger per `docs/slice2a-design-note.md` Decision 2's 2026-09-22 correction; `acr_values` is not used as a trigger anywhere in this project
2. **Reject authenticated-but-unverified access** — user has a valid session but does not hold the OSA claim; redirect to step-up verification
3. **Accept authenticated-and-verified access** — user holds `https://claims.kitsunekollective.demo/osa/acr=urn:kitsunekollective:au:osa:2021:part4a:16plus:estimated` (a namespaced output claim recording how the durable fact was established — not a trigger) on their Community Lounge API access token; render the page
4. **Apply `returnTo` convention** — after successful step-up verification, user is returned to `/community` (or the original referring page per Principle 6), not a fixed landing page
5. **Defend against malformed/missing claims** — if the token exists but the `osa/acr` claim is missing, malformed, or does not match the expected URN, treat as unverified (not a server error)

**Claim structure being validated** (per Decision 1 and Decision 6):
- Namespace: `https://claims.kitsunekollective.demo/osa/acr` (literal custom claim name; never `acr` — that is Auth0-reserved). This is the namespaced OUTPUT claim recording how the durable 16+ fact was established; it is read here, never sent as a request parameter — the route guard's redirect URL (below) carries no `acr_values`, only `audience`/`scope`.
- Value: `urn:kitsunekollective:au:osa:2021:part4a:16plus:estimated` (the only ACR accepted in Slice 2a-ii; higher tiers like `16plus:verified` will be added in Slice 3a but are not gated here)
- Placement: on the Community Lounge API access token (`https://api.kitsunekollective.demo/community-lounge` audience) only, never on the ID token
- Scope requirement: token must also carry at least one of `read:community_lounge` or `write:community_lounge` scope to be issued at all (scopes are independent of ACR per Decision 1 but are coupled at Post-Login issuance; a user with ACR but no scope cannot be issued a token)

**ACR hierarchy note for Slice 2a-ii** (per Principle 4): Only `16plus:estimated` is offered in Slice 2a-ii; there is no `16plus:verified` path yet. The route guard checks for exact URN match (or, in future slices when `16plus:verified` exists and is higher in the hierarchy, for the required URN *or any higher assurance level*). For Slice 2a-ii, the gate is simply: "does the token carry this exact claim, yes or no?" — no hierarchy evaluation needed yet.

**Scope-checking note** (per Decision 1): scopes are independent authorization concerns from ACR/assurance. The API middleware (not the route guard's responsibility, but mentioned for full context) will check that the request's action (reading vs. posting) matches the token's scope. The route guard's job is ACR/assurance only; scope validation is assumed to work correctly and is tested separately or as part of the API implementation.

---

## Test Coverage by Category

### A. Unit Tests (Fake Token Payloads — No Real Auth0 / Persona / ConnectID Required)

These tests exercise the route guard logic in isolation with synthetic token payloads. They run in the storefront's test harness with no external dependencies. **Automation: CI-ready now, write before or alongside implementation.**

#### A.1: Missing Access Token (Unauthenticated)

**Test:** User requests `/community` with no session cookie.

**Expected behavior:**
- Route guard detects no authenticated session
- Redirects to `/auth/login?audience=https://api.kitsunekollective.demo/community-lounge&scope=openid profile read:community_lounge write:community_lounge&returnTo=/community` (the Community Lounge audience/scope is the step-up trigger; `acr_values` is not part of this URL, per Decision 2's 2026-09-22 correction — see `storefront/app/community/page.tsx`'s `buildStepUpLoginUrl()`)
- Status: 302 or 307 (redirect, not 401)

**Assertion:** Unauthenticated user cannot bypass the gate via direct URL access.

---

#### A.2: Valid Session, Missing `osa/acr` Claim on Token

**Test:** User has a valid session and a Community Lounge API access token, but the token does not carry the `https://claims.kitsunekollective.demo/osa/acr` claim at all (e.g., a token issued before Slice 2a-ii's Post-Login Action added it, or manually created for testing without it).

**Expected behavior:**
- Route guard inspects the access token, finds the namespace custom claim is absent
- Treats this as "unverified" (user authenticated, but not 16+ assurance granted)
- Redirects to step-up verification flow (Auth0 login requesting the Community Lounge `audience`/`scope`, not an `acr_values` hint), not to a bare 401
- Alternatively, if the implementation distinguishes between "token exists but claim is missing" vs. "no token", either behavior (redirect to verification, or 401) is acceptable as long as it is documented and consistent

**Assertion:** A token with no OSA claim is not sufficient for access, even if the user is authenticated.

---

#### A.3: Valid Session, `osa/acr` Claim Present but Wrong Value

**Test:** Token carries `https://claims.kitsunekollective.demo/osa/acr`, but its value is:
- An empty string
- `null` or `undefined`
- A different URN (e.g., a typo: `urn:kitsunekollective:au:osa:2021:part4a:16plus:estimate` — missing the final "d")
- A completely different value (e.g., `something-else`)

**Expected behavior:**
- Route guard inspects the claim value
- Finds it does not exactly match `urn:kitsunekollective:au:osa:2021:part4a:16plus:estimated`
- Redirects to step-up verification (does not grant access, does not 500-error)

**Assertion:** Only the exact expected URN value is accepted; typos and wrong values are defensive-caught.

---

#### A.4: Valid Session, `osa/acr` Claim Correct, Missing or Wrong Scope

**Test:** Token carries the correct `https://claims.kitsunekollective.demo/osa/acr=urn:kitsunekollective:au:osa:2021:part4a:16plus:estimated`, but:
- The token has no `read:community_lounge` or `write:community_lounge` scope
- OR the token has `scope` claim but it is `null`, empty, or lists a different scope

**Expected behavior:**
- Route guard can check for scope presence as a secondary gate if desired, or defer scope validation to API middleware
- If route guard checks: redirect to step-up or return 403 Forbidden (guard-dependent; must be documented)
- If route guard does not check (only checks ACR): allow access to the page; scope validation occurs at API call time

**Note:** This test clarifies the boundary between route-guard responsibility (ACR) and API-layer responsibility (scopes). Both interpretations are valid; the implementation should document which is chosen and this test should reflect it.

**Assertion:** Missing or mismatched scope does not crash the guard; the guard's behavior is predictable and matches its documented scope-handling rule.

---

#### A.5: Valid Session, Both `osa/acr` Claim and Scope Correct

**Test:** Token carries:
- `https://claims.kitsunekollective.demo/osa/acr=urn:kitsunekollective:au:osa:2021:part4a:16plus:estimated`
- At least one of `read:community_lounge` or `write:community_lounge` in the scope
- Valid JWT signature, non-expired, correct audience

**Expected behavior:**
- Route guard validates the claim and scope
- Allows the request to proceed to `/community` page render
- Status: 200 (or 2xx success), page is rendered
- No redirect

**Assertion:** Verified user with correct scope reaches the gated page.

---

#### A.6: Malformed Token Payload (Invalid JSON / Corrupt Claims)

**Test:** Route guard receives a token with:
- Invalid JSON in the payload (cannot be parsed)
- Missing the expected claim object altogether (or at least, the section where OSA claims should live)
- Signature validation fails (expired, wrong signing key, tampered)

**Expected behavior:**
- Guard detects the token is invalid (via JWT library validation)
- Does not crash or expose internals
- Redirects to login/step-up or returns 401 Unauthorized (implementation-dependent; must be documented)
- Error handling is graceful

**Assertion:** Corrupt tokens do not cause server errors or information leakage.

---

### B. Integration Tests (Real Auth0 Tenant + Persona Verification Flow — Manual Testing, Blocked Until Environment Ready)

These tests require:
- Real Auth0 tenant configured per `docs/slice2a-auth0-dashboard-setup.md`
- Persona integration with the correct template ID and back-channel API access
- User account(s) available for testing
- **Automation: Blocked. No browser-automation testing (Playwright) per explicit user instruction. Human will manually verify these scenarios after the Auth0 tenant and Persona are set up.**

#### B.1: Unauthenticated User Completes Persona Verification

**Test:** Unauthenticated user clicks a link/button to access `/community`.
- Browser redirects to Auth0 login requesting the Community Lounge `audience`/`scope` (`audience=https://api.kitsunekollective.demo/community-lounge&scope=...read:community_lounge write:community_lounge`) — this is the step-up trigger, not `acr_values`
- User creates an account or signs in via Auth0 Universal Login
- Auth0 Post-Login Action intercepts and detects no `16plus_estimated` claim in `app_metadata`
- Action redirects to Persona's facial-liveness inquiry (hosted UI)
- User completes the facial liveness check
- Persona returns to Auth0's continuation endpoint with `inquiry-id` parameter
- Auth0 back-channel validates the inquiry status via Persona API
- On success: writes `app_metadata.16plus_estimated = true`, `app_metadata.16plus_estimated_inquiry_id = inq_...`, `app_metadata.16plus_estimated_date = <timestamp>`, `app_metadata.16plus_estimated_method = 'persona_facial'`
- Auth0 issues tokens with the correct namespaced OSA claims
- Browser is redirected back to `/community` (per `returnTo` convention) with the new session cookie
- `/community` page renders (user is now verified)

**Assertion:** Full end-to-end step-up verification flow works; new user can access Lounge after facial check.

---

#### B.2: Unauthenticated User Fails Persona Verification

**Test:** Unauthenticated user attempts `/community`, enters Persona verification, and the facial liveness check fails.
- Post-Login Action back-channel API call returns `status != 'completed'` or `verification status` indicates failure
- Action does **not** write the claim to `app_metadata`
- User is redirected to `/statutory-restriction` interstitial page (per Decision 5)
- Page displays a plain-language explanation of the Online Safety Act requirement
- User is offered options: "Return to Tier 0 Store" (navigates to `/`) or "Retry Verification" (returns to Persona)

**Assertion:** Failed verification blocks access, user is informed, and retry is offered. Compliance gate is enforced.

---

#### B.3: Authenticated User with Existing 16+ Claim (No Re-Verification Required)

**Test:** User previously completed Persona verification and holds `app_metadata.16plus_estimated = true`. User closes browser, returns the next day, and logs back in.
- Auth0 Post-Login Action checks `event.user.app_metadata.16plus_estimated`
- Finds it is `true`
- Does **not** redirect to Persona again
- Proceeds directly to step 9 (token issuance)
- User reaches `/community` without re-verification

**Assertion:** Existing claim is honored; user is not re-verified on every login.

---

#### B.4: `returnTo` Convention Works End-to-End

**Test:** User is not logged in. From the catalog page, they click a link to `/community`. The link is constructed as `/auth/login?audience=https://api.kitsunekollective.demo/community-lounge&scope=...read:community_lounge write:community_lounge&returnTo=/community` (no `acr_values`).
- Auth0 login completes, Post-Login Action runs verification
- After verification, Auth0 SDK redirects to the `returnTo` URL
- Browser navigates to `/community`, not a fixed `/` or `/dashboard` landing page

**Assertion:** `returnTo` parameter is respected; user returns to their intended page, not a default landing page, preserving UX continuity per Principle 6.

---

#### B.5: Claims Are on Access Token, Not ID Token

**Test:** After successful verification, inspect the tokens in the session:
- ID token (`id_token` JWT, if decoded): does **not** carry `https://claims.kitsunekollective.demo/osa/acr`, `osa/amr`, `osa/claims`, or `osa/verification`
- Access token for Community Lounge API (`access_token` JWT, audience = `https://api.kitsunekollective.demo/community-lounge`): **does** carry all four namespaced claims with correct values

**Assertion:** OSA claims are placed on the access token only per Decision 6, not duplicated onto the ID token.

---

#### B.6: AMR Value Is Correct (RFC 8176 Compliant)

**Test:** After successful Persona (facial liveness) verification, decode the access token and inspect:
- `https://claims.kitsunekollective.demo/osa/amr` claim value

**Expected value:** `["facliv"]` (an array containing the single string `"facliv"`)

**Assertion:** AMR value is the RFC 8176 standard identifier for facial liveness detection, per Decision 1.

---

#### B.7: Token Carries Multiple Namespaced Claims (Full Claim Shape)

**Test:** Decode the access token and verify all four namespaced OSA claims are present:
1. `https://claims.kitsunekollective.demo/osa/acr` → `urn:kitsunekollective:au:osa:2021:part4a:16plus:estimated`
2. `https://claims.kitsunekollective.demo/osa/amr` → `["facliv"]`
3. `https://claims.kitsunekollective.demo/osa/claims` → `{ "16plus_estimated": true, "16plus_verified": false, "18plus_verified": false }`
4. `https://claims.kitsunekollective.demo/osa/verification` → `{ "16plus_estimated": { "trust_framework": "au_osa_2021_part4a", "time": "<ISO-8601-timestamp>", "method": "persona_facial", "provider": "persona" }, "16plus_verified": null, "18plus_verified": null }` (or similar structure; the exact object shape is implementation-dependent but must match the pattern from Decision 1)

**Assertion:** All four claims are present, correctly named, and carry the expected values per Decision 1.

---

### C. Gating / Compliance Assertions (Verify Against Statutory Requirements)

These are not tests but gates — confirmation that the test coverage above is sufficient to sign off the slice.

#### C.1: Statutory Compliance — s 63D (16+ Minimum Age Requirement)

**Gate:** The test coverage above (A.1–A.6, B.1–B.2 especially) verifies that:
- Unauthenticated users cannot access `/community` without step-up verification
- Only users with the `16plus_estimated` claim in their token reach the page
- Unverified users (authenticated but no claim) are sent back to Persona

This satisfies the "reasonable steps" requirement of s 63D. **Signed off by:** `osa-compliance-specialist` (see `docs/slice2a-design-note.md` Compliance Sign-Off § s 63D).

#### C.2: Statutory Compliance — s 63DB (Non-Government-Alternative Requirement)

**Gate:** Slice 2a-ii implements Persona (non-government, facial liveness) only; ConnectID is deferred per Decision 4. The test coverage verifies Persona's path works end-to-end (B.1–B.3). Because Slice 2a offers no government-ID option, s 63DB's conditional requirement ("if using government ID, provide alternatives") is not triggered. Persona-only is compliant. **Signed off by:** `osa-compliance-specialist` (see `docs/slice2a-design-note.md` Compliance Sign-Off § s 63DB).

#### C.3: Statutory Compliance — s 63F (Biometric Data Destruction)

**Gate:** The test coverage assumes Persona's back-channel API (tested in B.1–B.2, via `auth0-specialist`'s Action implementation) validates the inquiry status. Persona's own API documentation states raw biometric data is destroyed post-verification; Auth0 stores only the reference `inquiry_id`. No raw facial scan data is ever stored by either system. This satisfies s 63F's mandatory destruction requirement. **Verified by:** `persona-specialist` confirming Persona's destruction behavior and `auth0-specialist` confirming Auth0 retention is reference-only; signed off by `osa-compliance-specialist` (see `docs/slice2a-design-note.md` Compliance Sign-Off § s 63F).

---

## Test Execution and Staging

### Unit Tests (Category A) — CI Ready

**When:** Write before or alongside `storefront-engineer`'s route-guard implementation.

**How:** Jest / Vitest (or equivalent existing test runner in the storefront codebase per Slice 1b conventions). Fake token payloads are created in the test itself or a test fixture; no external services needed.

**Responsibility:** `storefront-engineer` writes the code; `testing-strategist` confirms coverage against A.1–A.6 before implementation is marked complete.

**Pass criteria:**
- A.1: Unauthenticated redirect works
- A.2: Missing claim → unverified (no 500-error)
- A.3: Wrong claim value → unverified (no 500-error)
- A.4: Scope mismatch handling is documented and consistent
- A.5: Valid token allows access
- A.6: Corrupt token is rejected gracefully

---

### Integration Tests (Category B) — Deferred, Manual

**When:** After `auth0-specialist` has configured the Post-Login Action and Persona integration per `docs/slice2a-auth0-dashboard-setup.md`, and the human has provided access to a real Auth0 tenant + Persona account.

**How:** **No Playwright / browser automation per explicit user instruction.** Instead:
- Manual browser testing by the human or a team member
- Curl / API client calls to inspect tokens and verify claims if needed
- Auth0 Dashboard inspection (e.g., viewing `app_metadata` after a test verification)
- Real user walkthrough of the full flow

**Responsibility:** Human (or delegated team member) performs B.1–B.7; `storefront-engineer` and `auth0-specialist` are available to debug failures. `testing-strategist` reviews the results.

**Pass criteria:**
- B.1: Full end-to-end verification works; user reaches `/community` after Persona check
- B.2: Failed verification shows `/statutory-restriction` page; user is not granted access
- B.3: User with existing claim is not re-verified
- B.4: `returnTo` redirects work correctly
- B.5: Claims are on access token, not ID token
- B.6: AMR is `["facliv"]`
- B.7: All four namespaced claims are present and correctly valued

---

## Slice 2a-ii Definition of Done — Gating Verdict

**Slice 2a-ii is test-complete and ready for sign-off when:**

1. All **Unit Tests (Category A.1–A.6)** pass in CI.
2. All **Integration Tests (Category B.1–B.7)** pass after manual verification (human testing, curl inspection, Auth0 Dashboard review — not automated).
3. **Compliance assertions (Category C.1–C.3)** are confirmed:
   - Route guard prevents unauthenticated and unverified access per s 63D
   - Persona-only path satisfies s 63DB
   - Biometric data retention aligns with s 63F
4. **Implementation is complete:** `storefront-engineer` has delivered the route guard code, `auth0-specialist` has delivered the Post-Login Action, and `persona-specialist` has confirmed Persona integration is ready.
5. **`returnTo` convention (Principle 6) has been verified** end-to-end per B.4.

**Sign-off authority:** `solution-architect` (design correctness), `osa-compliance-specialist` (statutory compliance), `testing-strategist` (test coverage completeness).

---

## Notes for Implementation

- **Fake vs. Real:** Unit tests (A) are immediately actionable and should be written alongside or before route-guard code. Integration tests (B) are blocked until the Auth0 tenant and Persona are configured by the human and `auth0-specialist`, which may take days or weeks. Do not block unit-test completion on integration-test setup.
- **`returnTo` edge case:** If the user was redirected from an external link or navigates directly to `/auth/login` without a `returnTo` parameter, a sensible default (e.g., `/`) should be used instead of returning to `null` or causing a loop. This is implementation-dependent; document the fallback behavior.
- **Scope and ACR decoupling:** Decision 1 notes that scopes are independent from ACR/assurance. If the route guard also checks scope, that is defensible (belt-and-suspenders); if it defers scope to the API layer, that is also correct. Either way, document the chosen split and ensure no requests with wrong scope accidentally pass the gate.
- **Hierarchy future-proofing:** In Slice 3a, when `16plus:verified` is introduced, the guard's logic will need to extend from "exact match" to "required URN or higher in hierarchy." The unit tests above are written to be compatible with that extension — no refactor needed, just new test cases added for the higher tier.

---

**Test Plan Status:** Ready for implementation.

**Reviewed by:** `testing-strategist` (this document).

**To be signed off by:** `solution-architect` (design correctness), `osa-compliance-specialist` (statutory compliance), at the time Slice 2a-ii Definition of Done is assessed.
