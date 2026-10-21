# Slice 2a Design Note: Tier 1 Community Fan Lounge — Age-Verification Step-Up Route Gate

**Owner:** `solution-architect` (facilitating `auth0-specialist`, `oauth-oidc-jwt-specialist`, `persona-specialist`, `connectid-specialist`, `osa-compliance-specialist`). **Scope:** the detailed decisions, tradeoffs, and acceptance criteria for Slice 2a specifically. **Must NOT contain:** cross-slice architectural principles that outlive this slice — those live in `docs/solutionArchitecture.md` (Principles 4, 8, 9); this note explains *why* the decisions here were made. Implementation steps live in `docs/slice2a-auth0-dashboard-setup.md`; Persona API facts live in `docs/slice2a-persona-flow-confirmation.md` and `docs/slice2a-persona-verification.md`; they are linked, not restated.

**Status:** Design settled except the open rulings and verification items listed under Open Questions / Risks. `solution-architect` has signed for the technical shape; `osa-compliance-specialist` has signed with the government-ID departure excluded (see Review and Sign-Off); `project-owner` confirmation is separate. The Action source in `docs/slice2a-auth0-dashboard-setup.md` does not yet implement this note and must be reworked by `auth0-specialist` before implementation proceeds. Items marked "tenant test" are not verified.

## Purpose

Slice 2a introduces real age verification. A user attempting a gated route is informed, asked to consent, and sent through a step-up verification flow orchestrated entirely by an Auth0 Post-Login Action calling Persona, per Online Safety Act s 63DB. The slice builds the mechanics for both age thresholds (16+ and 18+) as configuration, gates `/community` (Part 4A, 16+) with a generic "you now have access" verified page, and leaves `/vault` (Part 9, 18+, Class 2) as the existing placeholder with configuration in place so it can be wired later. The social-feed mock UI behind `/community` comes after the mechanics work (Slice 2b).

## Decisions

### 1. Verification model, stored record, and token contract

**Levels** (fact actually verified, never implied): `16plus_estimated`, `16plus_verified`, `18plus_estimated`, `18plus_verified`. The estimated/verified split exists at both thresholds; the method is discoverable from the Persona API by verification type for selfie and ConnectID (Decision 3). **Methods** (identical for both thresholds, delivered inside one Persona inquiry template per threshold): `selfie`, `government_id`, `connectid`, all offered. A level is granted by any method whose inquiry carries an affirmative age result (method-agnostic pass rule, Decision 3); the method decides only the recorded `method` value and the provenance claims. Method-to-assurance mapping: `selfie` yields `*_estimated`; `connectid` yields `*_verified` (both observed on the 16+ template; 18+ assumption-based until an 18+ run is inspected); `government_id` yields `*_verified` but is PROVISIONAL and unobserved: its Persona-side yes/no age check is untrusted until configured and observed, so until then a government-ID completion cannot yield a level (Decision 3, Open Question 8).

**Hierarchy: two axes, not a chain.** Assurance (`estimated` < `verified`) crossed with threshold (`16` < `18`). A held level `(t, a)` implies `(t', a')` iff `t' <= t` and `a' <= a`. Downward closures:

| Held level | Satisfies |
|---|---|
| `16plus_estimated` | `16plus_estimated` |
| `16plus_verified` | `16plus_verified`, `16plus_estimated` |
| `18plus_estimated` | `18plus_estimated`, `16plus_estimated` (never `16plus_verified`) |
| `18plus_verified` | all four |

`16plus_verified` and `18plus_estimated` are incomparable, so there is no well-defined "highest held level". Nothing in the design is phrased in terms of one.

**Stored record (`app_metadata`).**

`app_metadata.osa = { verifications: [ { level, provider, method, template_id, inquiry_id, verification_types, verified_at } ], last_attempts: { '<threshold>': { outcome, inquiry_id, template_id, attempted_at } } }`

- `verifications[]` holds facts verified only. `level` is the fact actually verified. `method` is `'selfie' | 'connectid' | 'government_id'` (the last is PROVISIONAL and reachable only once its yes/no age check is trusted; Decision 3), derived from the verification types. No `reference_id` is stored (it equals the user id). No raw Persona response and no PII is stored.
- A record is appended only when the newly verified level is not already present (the array is bounded by the number of levels).
- Flat booleans are not stored (they would duplicate and drift). Existing PoC test users carry old flat keys: there is no lazy-migration code; delete those keys or re-verify the users.
- `verified_at` is for audit only. There is no expiry or re-verification logic (see Accepted Gaps).
- **`last_attempts` (UX routing record, never a gate).** Bounded to one entry per threshold (`'16plus'`, `'18plus'`), overwritten on each attempt: `{ outcome: 'not_of_age' | 'inconclusive', inquiry_id, template_id, attempted_at }`. It stores NO age, date of birth, estimated age or band, PII, or raw response. Its only purpose is choosing which unverified page to render; it never blocks or permits anything, and a stored `not_of_age` is deliberately not used to prevent a re-attempt (Accepted Gaps).
  - `not_of_age` is recorded only if the inquiry is `completed`, the relevant verification `passed`, AND Persona's own yes/no answer is affirmatively negative (rules in Decision 3; PROVISIONAL until a failing run is observed). The Action only reads that yes/no signal; it never computes or holds an age. Every other non-success outcome is `inconclusive` or no write.
  - On a later success: append the verification and delete `last_attempts[t]` for every threshold `t` the new level's closure satisfies (an 18+ success clears the 16+ entry too). The mint ignores any `last_attempts` entry whose threshold is already satisfied by the held closure.
  - The Action builds the next `osa` object from a local variable and writes the whole `osa` object via `api.user.setAppMetadata` (nested-merge behaviour is unverified, and Action writes are not visible in `event.user` until the flow completes; Open Question 9).
- Nothing else writes `app_metadata`: the tenant's built-in/Marketplace Persona connector is being removed, and the custom Post-Login Action is the only mechanism. Anything that writes `app_metadata.osa` other than the Action is a defect.

**Closure is derived at mint time.** Verification writes only the fact actually verified, so `app_metadata` is a clean audit record (no phantom lower-level record). The hierarchy (Principle 4) is applied only when minting the token claims. Consumers check only the token claim for the level they need — there is no fallback lookup of a higher level.

**Token claims.** All are set with `api.accessToken.setCustomClaim(...)` on the **audience access token only**. The ID token, `/userinfo`, and `session.user` never carry them. `acr` and `amr` are Auth0-reserved claim names and are never set literally (setting them silently no-ops). Namespace: `https://claims.kitsunekollective.demo/osa/...`.

| Claim | Value |
|---|---|
| `osa/claims` | `{ "16plus_estimated": bool, "16plus_verified": bool, "18plus_estimated": bool, "18plus_verified": bool }`, all four always present, equal to the union of the downward closures of every stored `verifications[]` entry |
| `osa/acr` | ACR URN for the provenance level (below); absent when nothing is held |
| `osa/amr` | AMR array for the provenance level's method (below); absent when nothing is held |
| `osa/ivm` | Identity-verification method for the provenance level's method (below); absent for `selfie` and when nothing is held |
| `osa/verification` | Real records only (the `verifications[]` entries; closure-implied levels get no entry); `[]` when none |
| `osa/last_attempt` | `{ threshold, outcome }`, emitted only for the audience's threshold and only when the held closure does not satisfy the level that audience requires; routing hint only (Decision 2) |

**Mint rule.** One function computes `osa/claims` (union of closures), picks the provenance level by the total precedence `18plus_verified > 18plus_estimated > 16plus_verified > 16plus_estimated` among stored entries, and takes `osa/acr`, `osa/amr` and `osa/ivm` from that entry. The precedence is for provenance only; no gate reads it. The "just verified" path and the "already satisfied" path both call this single function. `osa/acr`/`osa/amr`/`osa/ivm` are a provenance record of how a durable fact was established, not a live signal about the current authentication event. For a user whose closure does not satisfy the requested level, the gated scope is withheld (Decision 2) and the claims reflect what is actually held (all false for a never-verified user).

**Method claims are provenance only.** The method is a log of what the user chose; it is never an input to any gate. Downstream consumers need only `aud` + `scope` + `osa/claims`.

**ACR URNs** (RFC 8141 syntax validated for the first three in an earlier pass; the new one follows the same pattern):

| Level | ACR URN |
|---|---|
| `16plus_estimated` | `urn:kitsunekollective:au:osa:2021:part4a:16plus:estimated` |
| `16plus_verified` | `urn:kitsunekollective:au:osa:2021:part4a:16plus:verified` |
| `18plus_estimated` | `urn:kitsunekollective:au:osa:2021:part9:18plus:estimated` |
| `18plus_verified` | `urn:kitsunekollective:au:osa:2021:part9:18plus:verified` |

The `part4a` / `part9` segment names the statutory basis of the threshold, not an assurance claim. Naming a level does NOT assert that the level is adequate under s 108 (Open Question 1).

**Method claim values** (checked against the drafts' current text; all cited sources are IETF Internet-Drafts, not RFCs or registered values):

| Method | `osa/amr` | `osa/ivm` |
|---|---|---|
| `selfie` | `["facliv"]` | absent |
| `government_id` | `[]` | `["phy"]` |
| `connectid` | `[]` | `["connectid"]` |

- `selfie` → `facliv`: `draft-skyfire-oauth-amr-values-02` §3.7 (IANA §7.1.7). RFC 8176 has only `face`. Disclosed stretch: `facliv` is a liveness-based authentication method; using it for age *estimation* is a loose fit, but it is the only standard value available.
- `osa/ivm` is `https://claims.kitsunekollective.demo/osa/ivm`, namespaced because `ivm` is a claim defined by an unregistered draft (`draft-skyfire-oauth-id-verification-02` §3.1; `phy` = "Physical ID Document Verification" §3.2.5). It is an identity-verification method, not an authentication method, so it is kept out of `amr` (hence `government_id` has an empty `amr`).
- `connectid` → `ivm` value `connectid`: an **unregistered, agreed** value (the draft permits agreed unregistered values). No registered `ivm` value fits (`dbv` and `dig` are not accurate and are not borrowed). No `x-` prefix. `amr` is `[]`.

**Scopes.**

- *Gated scopes:* `read:community_lounge` / `write:community_lounge` on the Community audience; `access:collectors_vault` on the Vault audience.
- *Status scopes (non-gated, new):* `status:community_lounge` on the Community audience, `status:collectors_vault` on the Vault audience (names suggested). Requesting one never triggers a Persona redirect; the guard requests it together with the gated scopes so a token is always obtainable and the Action always runs (Decision 2).
- Scope is the authorization grant; the `osa/*` claims are the assurance facts. To withhold a gated scope from a user who does not hold the required level, the Action calls `api.transaction.removeTargetScope` (documented; updates `target_scopes`), with `api.accessToken.removeScope` as a belt-and-braces fallback. The Action never calls `addScope` (it bypasses RBAC). Observable effects of the two removal calls are a tenant test.

**Consumer check.** A resource checks `aud` + `scope` (RFC 6749 §3.3) + `osa/claims` for the level it needs. `/community` requires `osa/claims['16plus_estimated'] === true` (all four levels satisfy it by closure). `/vault` requires `osa/claims[VAULT_MIN_LEVEL]` with `VAULT_MIN_LEVEL = 18plus_estimated` (a guard-config parameter; `18plus_verified` satisfies it by closure, so `/vault` accepts either). The minimum is config; raising it to `18plus_verified` is a separate decision (see Open Questions, item 2). If `VAULT_MIN_LEVEL` is missing or not one of the four level names, the guard FAILS CLOSED: it denies access to `/vault` for every user (no verified render, no Persona redirect) and logs a configuration error that names the problem but no user data. The same applies to any Action-side use of the parameter. Scope alone never proves verification. `osa/last_attempt` is never a verification signal.

**Example claims** (Community audience access token; prefix `https://claims.kitsunekollective.demo/osa/` shown as `osa/`):

Unverified, never attempted (gated scope requested via refresh and withheld):

```json
{ "scope": "openid profile email offline_access status:community_lounge",
  "osa/claims": { "16plus_estimated": false, "16plus_verified": false, "18plus_estimated": false, "18plus_verified": false },
  "osa/verification": [] }
```

Unverified, last check not of age:

```json
{ "scope": "openid profile email offline_access status:community_lounge",
  "osa/claims": { "16plus_estimated": false, "16plus_verified": false, "18plus_estimated": false, "18plus_verified": false },
  "osa/verification": [],
  "osa/last_attempt": { "threshold": "16plus", "outcome": "not_of_age" } }
```

`16plus_estimated` holder:

```json
{ "scope": "openid profile email offline_access status:community_lounge read:community_lounge write:community_lounge",
  "osa/acr": "urn:kitsunekollective:au:osa:2021:part4a:16plus:estimated",
  "osa/amr": ["facliv"],
  "osa/claims": { "16plus_estimated": true, "16plus_verified": false, "18plus_estimated": false, "18plus_verified": false },
  "osa/verification": [ { "level": "16plus_estimated", "provider": "persona", "method": "selfie", "...": "..." } ] }
```

`18plus_estimated` holder (no `last_attempt`):

```json
{ "scope": "openid profile email offline_access status:community_lounge read:community_lounge write:community_lounge",
  "osa/acr": "urn:kitsunekollective:au:osa:2021:part9:18plus:estimated",
  "osa/amr": ["facliv"],
  "osa/claims": { "16plus_estimated": true, "16plus_verified": false, "18plus_estimated": true, "18plus_verified": false },
  "osa/verification": [ { "level": "18plus_estimated", "provider": "persona", "method": "selfie", "...": "..." } ] }
```

### 2. Step-up flow: Action-orchestrated, website decides from token claims

**Roles.**

- **Website (and MCP, same pattern):** uses the Auth0 Next.js SDK (`@auth0/nextjs-auth0` v4). For every gated area (`/community`, `/vault`) the page guard calls `getAccessToken({ audience, scope })` (gated scopes plus the status scope) and reads `osa/claims` for the level the route needs (Decision 1, Consumer check). The token is acquired lazily and uniformly for both audiences through the MRRT refresh exchange (below). If the required entry is missing or false (treated identically), the user does not hold the level and the website renders the page selected by the unverified-page rules below; the user's click on that page sends them to the SDK's `/auth/login` route with the audience and the **gated** scope for the required level (the step-up). MCP reads the token claims and, if unverified, kicks off the same step-up. There is no website return route, no Management API client, and no Persona key in the website.
- **Post-Login Action** (all of the following, and nothing else does any of it), using the Action API objects: the requested-scope trigger (`event.transaction.requested_scopes`), Persona inquiry creation and the Persona redirect (`api.redirect.sendUserTo`; see Persona hand-off below), `/continue` handling (`onContinuePostLogin`), the `app_metadata` write (`api.user.setAppMetadata`), claim minting (`api.accessToken.setCustomClaim`), and scope withholding (`api.transaction.removeTargetScope`). The only direct REST calls in the design are Action → Persona API (creating and fetching the inquiry); the website and Action make no raw calls to Auth0 endpoints.

**Standard login and lazy token acquisition: no consent page, no redirect.** The storefront's plain login is audience-less: scope `openid profile email offline_access`, no gated or status scope, no audience. It never starts a Persona inquiry. Both audience tokens (Community and Vault) are then acquired lazily and identically via MRRT: `refresh_token.policies` on the client lists both audiences, each with its status scope and gated scopes, and the guard calls `getAccessToken({ audience, scope })` when the gated area is first hit. That is a refresh exchange (`protocol === 'oauth2-refresh-token'`), so the Action runs, reads `app_metadata.osa`, and:

- if the user holds the required level, grants the gated scope and mints true claims, so the page proceeds transparently to the gated content (a returning verified user needs no consent page and no redirect);
- if not, withholds the gated scope and mints the all-false claims plus `osa/last_attempt` if one is recorded. A redirect is impossible on a refresh, so nothing is started.

An interactive Persona redirect can start only from `/auth/login` with a gated scope, reached by the user's click on page (i) or (ii). No audience needs to be requested at login. An `osa/last_attempt` on the ID token and accepting page (ii) only within the session of a failed return are not adopted.

**Trigger rule.** Decide the audience from `event.resource_server.identifier`. Redirect to Persona if and only if all hold: `requested_scopes` contains a gated scope; `event.transaction.protocol !== 'oauth2-refresh-token'`; `api.redirect.canRedirect()` is true (it is false for refresh-token, resource-owner and `prompt=none` requests); and the level the request requires is not in the held closure. Otherwise the Action mints only. A holder who satisfies the required level is never redirected, and a redirect is only for the missing threshold/assurance. The Action does not depend on `event.refresh_token` (Enterprise-only). `requested_scopes` is the unmodified request (a request, not a grant); `target_scopes` is live. The trigger is scope/audience, not `acr_values`: `acr_values` (OIDC Core §3.1.2.1) specifies how *this authentication* should be performed, and an age-verification gate is an authorization question; `acr_values` is not used for this purpose anywhere in the design. Any inability to derive the audience or required level fails closed.

**Decision table.**

| Request | Held closure | Interactive login | Refresh exchange |
|---|---|---|---|
| No gated scope (status scope only) | any | mint only | mint only |
| Gated scope | satisfies required level | mint, grant gated scope, no redirect | mint, grant gated scope |
| Gated scope | does not satisfy | redirect to the template for the required level's threshold | withhold gated scope, mint with `last_attempt`, never redirect (back-channel cannot redirect) |
| `/continue` returns, earned level lower than required | partial | mint what was earned, withhold gated scope, no re-redirect | n/a |
| `/continue` non-success | any | write `last_attempts` per Decision 1, withhold gated scope | n/a |

The 18+ inquiry uses `PERSONA_TEMPLATE_ID_18PLUS`; the 16+ inquiry uses `PERSONA_TEMPLATE_ID_16PLUS`.

**Persona hand-off.** When the Trigger rule says redirect, `onExecutePostLogin`:

1. Creates an inquiry with a back-channel `POST /api/v1/inquiries` to the Persona API: `inquiry-template-id` from the per-threshold secret and `reference-id` = the Auth0 `user_id` (the deprecated top-level `reference-id` field is deliberately used for the first iteration). The call has a timeout of about 8-10 seconds.
2. Stores the returned inquiry ID in transaction metadata: `api.transaction.setMetadata('persona_inquiry_id', id)`.
3. Redirects with `api.redirect.sendUserTo('https://withpersona.com/integrations/auth0-verify', { query: { 'inquiry-id': id, 'auth0-domain': event.request.hostname } })`. This is Persona's Auth0-specific endpoint (the same pattern as Persona's out-of-the-box Auth0 connector): it recovers Auth0's resume `state` and returns the user to `https://<domain>/continue`. The endpoint and its parameters come from a Persona technical expert and are not in Persona's public documentation; it is confirmed working live end to end for the 16+ ConnectID path on the demo tenant; the remaining live checks are listed in [`slice2a-persona-flow-confirmation.md` § 1](slice2a-persona-flow-confirmation.md).

Fail closed: any failure to create the inquiry (Persona down, timeout, malformed response, an inquiry ID of unexpected format, a missing secret) withholds the gated scopes, performs no redirect, and logs a generic outcome only.

A new inquiry is created on every interactive gated-scope login; inquiries are not reused across logins, and abandoned inquiries accumulate (accepted for v1).

`onContinuePostLogin` reads the inquiry ID only from `event.transaction.metadata`, never from the returning query string (browser-controlled). Missing or malformed metadata is refused. It then retrieves the inquiry with a back-channel `GET` and runs the validation in Decision 3. The storefront has no part in the Persona return leg (no forwarding page, no return route), and no Persona redirect-URI allow-list is involved. The privacy rule (Principle 10) is unaffected: only Persona's yes/no answer is consumed.

**Why the SDK's `/auth/login` is the step-up entry for both unauthenticated and already-authenticated users** (verified against `@auth0/nextjs-auth0` v4 source and Auth0 docs):

- `/auth/login` performs a full-page redirect through Auth0's authorization endpoint, forwarding every query parameter except `returnTo`. With no `prompt` parameter set and a valid Auth0 SSO session, Auth0 reuses the session without showing a login form; the Post-Login Action still fires and evaluates the requested scope. The step-up URL never sets `prompt`.
- Going through the SDK route (not a hand-built authorization URL) keeps the SDK's PKCE/state transaction cookie intact so its `/auth/callback` works.
- A silent `getAccessToken({ audience, scope })` cannot start step-up: it uses a back-channel refresh grant, and Auth0 documents that Action redirects fail in that context ([Redirect with Actions](https://auth0.com/docs/customize/actions/flows-and-triggers/login-flow/redirect-with-actions)); Auth0's typed `MfaRequiredError` models only native MFA, not a custom Action gate. `getAccessToken` remains correct for *reading* the current token's claims to decide render state.
- The SDK caches per-audience tokens until expiry. Step-up is a full `/auth/login` that replaces the cached token; `getAccessToken({ audience, refresh: true })` is only needed if fresh claims are required out-of-band (tenant test: stale cached token after verification).

**End-to-end (gated route, either threshold):**

1. For gated paths only, `storefront/proxy.ts` first calls `getAccessToken(request, response, { audience, scope })` (audience and scope from the gate configuration for that path) purely so the refreshed per-audience token set is persisted to the session cookie, which a Server Component cannot do. The proxy never reads claims, never decides access and never redirects; an error there is swallowed and the request continues with nothing granted. The route's page guard then calls `getAccessToken({ audience, scope })` (served from the SDK cache, or lazily via the MRRT refresh exchange where the Action grants or withholds the gated scope per `app_metadata`) and reads `osa/claims` for the required level. Held (claim true) → render the gated page. Otherwise (token unobtainable, claim missing or false) → the page is selected by the unverified-page rules below: no recorded earlier attempt → page (i); a recorded `not_of_age` attempt → page (ii).
2. The page renders in place; no authorization request is made until the user clicks "agree and proceed to verification".
3. Click → SDK `/auth/login?returnTo=<route>&audience=<level audience>&scope=openid profile offline_access <gated scopes>`.
4. Auth0 authenticates (or reuses the SSO session). `onExecutePostLogin` applies the Trigger rule and decision table. Level already held → mint (step 8).
5. Not held → the Action creates the inquiry (`reference-id` = the Auth0 `user_id`; validation in Decision 3 rejects an inquiry where it is absent or different), stores its ID in transaction metadata and redirects to Persona's Auth0 endpoint (Persona hand-off above).
6. The user completes (or abandons) the inquiry and Persona returns them to Auth0's `/continue`.
7. `onContinuePostLogin` (unchanged by the mint-only branch) reads the inquiry ID from transaction metadata (refuse if absent), re-derives the threshold server-side (deny if it cannot), fetches the inquiry from the Persona API, validates it (criteria A), and computes the outcome. Success: append the verification, clear satisfied `last_attempts`, mint. Non-success or an earned level below the required one: write `last_attempts[t]` per Decision 1 (or nothing), withhold the gated scope, mint what is held with `osa/last_attempt` set where applicable.
8. Auth0 issues the audience access token (minted claims per Decision 1) and the storefront returns the user to `returnTo`; the same guard runs again and sees the result.

**Website states.** Gating rule: claims missing OR false = level not held, identical. The website selects among three presentations from `osa/claims` and `osa/last_attempt` (a routing hint, never a verification signal):

- **(i) Informational Online Safety Act page** — level not held and no `osa/last_attempt` with a `not_of_age` outcome for the requested threshold. End-user-friendly explanation of the legal reason and data handling (criteria B), with two equal-weight actions, "agree and proceed to verification" and "go back" (to the storefront); no default-highlighted accept. While government ID is offered without an observed age result, the page states plainly, next to the government-ID option, that government ID is not yet accepted in this demo and the check may not complete, and that the user can use selfie or ConnectID instead (criterion G; the signature of `osa-compliance-specialist` depends on it).
- **(ii) Not-confirmed page** (`/age-check-not-confirmed`) — `osa/last_attempt.outcome == 'not_of_age'` for the requested threshold. Non-punitive wording: "Our last check could not confirm you meet the age requirement for this section." It must not state or imply the user's age, and must not say "too young". It offers "check again" or "cancel / back to storefront". "Check again" routes to page (i) so the full disclosures and a fresh click precede any Persona redirect (earlier consent does not carry over). Shown only to the authenticated user; the outcome is never placed in URLs, query strings, or logs. This page is built only if Open Question 6's dependency is met; otherwise it is not built and page (iii)'s message is used for every non-success outcome, and the route is retired.
- **(iii) Neutral failure message** — any technical failure, declined, failed, expired, needs_review, abandoned, or unknown outcome (`inconclusive`): "we couldn't complete the check, you can try again", presented with page (i)'s interstitial. Never page (ii).

`/age-check-not-confirmed` is distinct from page (i), which explains *why verification is about to happen*; its job (explain why verification did not succeed) is page (ii)'s, so there is a single page for it.

**Failure handling.** Incomplete, failed, pending, or abandoned inquiry → no verification write, no verified mint; the user stays as they were and may start again. There is no retry limit or cooldown and no webhook (Accepted Gaps). Any validation failure, inquiry-creation failure or Persona API error fails closed. For a user not holding the required level the audience token is still issued, with the gated scope withheld and `osa/claims` reflecting what is held, so the route denies.

**`osa/last_attempt` token surface.** `{ threshold, outcome }` only, emitted for the audience's threshold and only when the held closure does not satisfy the required level. `attempted_at` and `inquiry_id` stay in `app_metadata` and are not put in the token: routing needs only the outcome and threshold. Consumers never treat it as verification; `osa/claims`, scope and `aud` remain the only gating inputs. It reaches returning users through the plain-login status-scope mint (above).

**Tenant and configuration needed** (done by hand unless noted; none verified): a non-gated status scope per API; Allow Offline Access and Skip Consent (first-party) on both APIs; client grants that include the gated scopes (otherwise RBAC/grant filtering removes them); `refresh_token.policies` covering both the Community and Vault audiences, each with its status and gated scopes (Management API; Deploy CLI support unverified); the login requests `offline_access` so a refresh token is issued; Action secrets `PERSONA_TEMPLATE_ID_16PLUS`, `PERSONA_TEMPLATE_ID_18PLUS` and the Persona API key (manual or CLI keyword mappings); the Action bound to the Post-Login flow; the storefront `authorizationParameters` change (code).

**Live-tenant verification items** (tenant tests; not claimed verified):

- First-time silent refresh for an audience the first login never requested (Community or Vault) returns a token via MRRT.
- Verified user via refresh: gated scope granted, true claims, no redirect, no consent page.
- Unverified user via refresh: gated scope withheld, claims false, `last_attempt` present when recorded.
- Refresh exchange (`getAccessToken({ audience, scope })`): Action runs, `protocol` is `oauth2-refresh-token`, `app_metadata` is current, no redirect attempted.
- Gated scope via `/auth/login` by an unverified user: Persona redirect fires.
- Persona hand-off end to end: the `auth0-verify` endpoint accepts `inquiry-id` and `auth0-domain`, returns the user to `/continue` with Auth0's resume state intact, and `persona_inquiry_id` set via `api.transaction.setMetadata` is present in `event.transaction.metadata` in `onContinuePostLogin`.
- `api.redirect.canRedirect()` is false for refresh-token and `prompt=none` requests.
- `removeTargetScope` versus `removeScope`: observable effects.
- `requested_scopes` contents during a refresh.
- Stale cached token after verification; whether `refresh: true` fixes it.
- Audience missing from `refresh_token.policies`: fallback behaviour.
- `setAppMetadata` nested-merge.
- `refresh_token.policies` via Deploy CLI.
- MRRT when the first login never requested the second audience.

### 3. Persona configuration: per age threshold, config-only extension

Persona config is per threshold:

`THRESHOLDS = { '16plus': { audience, gatedScopes[], statusScope, personaTemplateIdSecretName: 'PERSONA_TEMPLATE_ID_16PLUS' }, '18plus': { audience, gatedScopes[], statusScope, personaTemplateIdSecretName: 'PERSONA_TEMPLATE_ID_18PLUS' } }`

Methods are identical for both thresholds (selfie, government ID and ConnectID, offered as equal choices inside one template per threshold). Adding another threshold/template is a config-only change: one new `THRESHOLDS` entry and one new secret, no code-path change. Template IDs are held in Action Secrets (the only externalized-value mechanism available to an Action), not literals; they are not sensitive, externalization is the point. The Action is one threshold-parameterized Action (not two Actions, not a Module). (Classic Rules/Hooks are end-of-life 2026-11-18, so Actions are the only option.)

**Action source layout.** The Action is one CommonJS file, `auth0Tenant/actions/age-verification/age-verification.js`, exporting only `onExecutePostLogin` and `onContinuePostLogin`, with no dependencies, no build step and no bundler, so the file that is tested is the file that is deployed. The closure, precedence and mint-claims logic, the Trigger rule and decision table, `validateInquiry` and the Persona fetch are plain functions inside that file; their names are not a contract, the two exported handlers are. Tests live in `auth0Tenant/actions/age-verification/test/` and exercise the exported handlers with `fetch` stubbed: `behaviour.test.js` (table-driven), `golden/` (a characterisation suite with recorded transcripts, invariants and mutations) and `gates.js`, which `npm test` runs (lint reported as SKIPPED because no linter is installed, which is not a pass; a load/ReferenceError smoke test in a fresh context holding only Auth0's globals; the `node:test` suite; the mutation script). The mint-only branch is evaluated ahead of the gated branch in `onExecutePostLogin`; `onContinuePostLogin` is unchanged by it.

**Templates.** One Persona template per threshold (16plus, 18plus), each containing all methods (selfie, ConnectID, government ID). The 18+ template is a clone of the 16+ template with an added template field `connect_id_over_18`. Assurance is therefore a result-time distinction read from the inquiry's verifications, not a request-time template choice. Consequence the user must know: until a government-ID age result has been observed and mapped, a user who chooses government ID completes the Persona check but is not accepted (neutral "could not complete" message, page (iii)); selfie and ConnectID are unaffected.

**Level computation (`validateInquiry`).** The level is computed **only** from the Persona inquiry fetched server-side by the Action. All of the following must hold, else the Action fails closed. URL parameters are never evidence: the returning query string is not read, and the inquiry ID comes from transaction metadata.

- `data.attributes.status === 'completed'`.
- `data.attributes['reference-id'] === ` the Auth0 `user_id`.
- `data.relationships['inquiry-template'].data.id` equals the configured template for the attempted threshold.
- **Method-agnostic pass rule.** The verifications are the types in `data.relationships.verifications.data[]`, matched to `included[]` by id. Each verification is evaluated on its own against the table below. The inquiry yields a level if at least one verification carries an AFFIRMATIVE YES/NO AGE ANSWER that Persona has already produced, in a documented, observed place (a named check whose status is `passed`, or a boolean inquiry field); a verification type with no such observed signal carries none (accept only on that explicit yes/no pass, never infer from `completed`, a `passed` verification status, or "all checks passed"). **Privacy principle (`docs/solutionArchitecture.md` Principle 10): the Action never reads, derives, computes, stores or logs a user's actual age, date of birth or age band, not even transiently; the only age input it consumes is Persona's yes/no answer.** The selfie estimated-age number and any birthdate attribute are therefore never read. If several verifications carry an affirmative result, the `*_verified` one wins and its method is recorded. A verification without an affirmative result contributes nothing and does not by itself veto another verification's affirmative result. **Mixed sets (ruling):** if an inquiry contains a government-ID verification AND a selfie verification and only the selfie age check qualifies, the result is `<threshold>_estimated` with method `selfie`; this is intended, because the level follows the evidence that actually proves age, never the strongest-looking document. The effect is that a user who also supplied a government document is recorded as estimated (not verified) until government ID is mapped; `verification_types` still records both types for audit. If none carries one, the inquiry is `inconclusive` (neutral page (iii)); it is never mapped to a level by guess.

| Verification set | Condition | Method | Level | Status |
|---|---|---|---|---|
| `verification/selfie` | included selfie verification `attributes.status === 'passed'` AND its `checks[]` contains `selfie_age_threshold_comparison` with status `passed` | `selfie` | `<threshold>_estimated` | Observed on 16+; 18+ assumed from the clone |
| `verification/digital-id-connect-id` | verification status `passed` AND `data.attributes.fields.connect_id_over_16.value === true` (boolean) on the 16+ template | `connectid` | `16plus_verified` | Observed on 16+ |
| `verification/digital-id-connect-id` | verification status `passed` AND `fields.connect_id_over_18.value === true` on the 18+ template | `connectid` | `18plus_verified` | PROVISIONAL: unobserved (field newly added; no 18+ inquiry inspected with it) |
| `verification/government-id` | PROVISIONAL, untrusted: verification status `passed` AND check `id_age_comparison` status `passed`, admissible ONLY once the Persona dashboard age threshold for that check is configured (16 on the 16+ template, 18 on the 18+ template) and an under-age run has been observed failing. Deriving age from the verification's birthdate is REJECTED (privacy principle). A failed verification never qualifies and never blocks a passed one | `government_id` | `<threshold>_verified` | Until both follow-ups are done the Action treats it as carrying no yes/no answer, so a completed government-ID check yields NO level (Open Question 8) |
| any other verification type | n/a | n/a | n/a | No affirmative yes/no answer; contributes nothing |

Selfie rules. `selfie_age_threshold_comparison` has requirement `not_required`, and other `not_required` checks (e.g. `selfie_glasses_detection`) can be `failed` while the verification still passed. The Action must therefore read the named age check's status itself and must NOT rely on inquiry status, verification status alone, or "all checks passed". The threshold the check compares against is not visible in the output; it is determined by the template (16+ vs 18+).

ConnectID rules. The ConnectID verification object has no checks and no age attribute; the age outcome lives only in the inquiry field. The redirect URL value `fields[connect-id-over-16][value]` is unsigned and must never be used. User-confirmed, not independently verified: the field is written by the Persona inquiry flow and a user cannot overwrite it. Persona's documentation says template fields can be set by user input, prefill, API update or redirect return, so the dual condition (passed ConnectID verification AND field true) stays as defence. Recommended, non-blocking: the user asks Persona support to document how the field is populated.

Outcome rules. Only `completed` has been observed (`decisioned-at` null on these); there is no `abandoned` status. Record `not_of_age` only when the inquiry is `completed`, the relevant verification passed, and Persona's yes/no answer is affirmatively negative (`connect_id_over_16`/`connect_id_over_18 === false`, or the selfie age check present with a non-passed status); never from a computed or numeric age. This is PROVISIONAL until a failing run is observed (the user expects an under-age user to come back failed/false; unobserved). Every other non-success is `inconclusive`.

Method discoverability. Method is settled for selfie and ConnectID by verification type; for government ID the type is known but its age-result location is not (Open Question 8). The estimated/verified split is kept at both thresholds. `last_attempts` stays keyed per threshold (`16plus`, `18plus`).

**Data minimisation in the Action.** The raw Persona response contains biometric and sensitive material (selfie/photo/video URLs, face coordinates, similarity scores, estimated age, device-behaviour signals, and empty-but-declared birthdate/email/ID fields), none of which the Action reads for age purposes (privacy principle, Decision 3). The Action never persists or logs the raw response, logs only inquiry id and outcome (criterion D), and extracts an allowlist only.

**Key-name styles.** Top-level attributes and relationships are kebab-case (`reference-id`, `inquiry-template`); inquiry fields and check names are snake_case (`connect_id_over_16`, `selfie_age_threshold_comparison`). Code and tests handle both; this is recorded for the Persona fetch and `validateInquiry` code in the Action file.

### 4. ConnectID and s 63DB

ConnectID is offered alongside Persona's selfie and government-ID methods as an equal choice (its integration mechanics are `connectid-specialist`'s; the design treats it as a method of the verification step). The method used is never a gate input.

**s 63DB scope.** On `docs/online-safety-act-summary.md` §2.2, s 63DB sits in Part 4A (social media); nothing in the summary extends it to Part 9 / s 108. For 16+ templates, s 63DB(2) applies directly: government ID may be used only if a reasonable alternative non-government means is simultaneously provided, so **16+ templates must always offer selfie estimation** (this holds if government ID is added later, and is also the working assumption for ConnectID until its accreditation is resolved). That s 63DB(2) is also active for the 18+ step is a conservative project assumption; selfie stays offered on both thresholds as a conservative design choice. This ruling rests on the summary, not on statute text.

**ConnectID characterisation (open fact) and compliance position.** ConnectID is a privately operated, bank-backed identity exchange (Australian Payments Plus), not a government service. Its accreditation under the Digital ID Act 2024 is UNCONFIRMED: the vendor says the exchange is accredited, the primary ACCC register has not been read, and any accreditation applies to the exchange service, not necessarily to the age-claim product (`docs/slice2a-connectid-claim-review.md`). The factual resolution is Open Question 3.

*Position of `osa-compliance-specialist` on s 63DB(2).* On the summary's §2.2, the s 63DB(1) restriction covers two things: government-issued ID documents, and *accredited Digital ID services under the Digital ID Act 2024*. The restricted category is therefore defined by accreditation as well as by government issuance, so private operation does not take an accredited service out of it. Accordingly: (a) if ConnectID is accredited, treat it as inside the restricted category; it cannot be the s 63DB(2) "non-government alternative", and selfie is; (b) if it is not accredited, it falls outside the s 63DB(1) wording and is not itself a restricted means. Until Open Question 3 is resolved, the project assumes (a). The summary's §5.2 phrase "non-government alternative (Persona/ConnectID)" is loose shorthand, is in tension with §2.2, and is not relied on for ConnectID. The design is unaffected either way: selfie is always offered on 16+ templates (and on 18+ by conservative choice), so a non-government route exists regardless of ConnectID's status.

*What cannot be determined from the summary:* the statute text and whether it defines or uses "government" in s 63DB(2); whether accreditation of the exchange extends to the age-claim product, and whether using that product is "using an accredited Digital ID service"; whether Persona's mediation of ConnectID changes the characterisation; and whether the summary's paraphrase of s 63DB(1) is accurate. These need the statute or legal advice, not the summary.

*Eligibility limit supports selfie-always.* ConnectID requires an Australian bank account at a participating bank, and Persona notes weaker coverage for 16-17 year olds (`docs/slice2a-connectid-claim-review.md`). Many 16+ users therefore cannot use it; offering selfie on 16+ is both a s 63DB(2) requirement and the practical route for those users, and no design option may make ConnectID the only path.

### 5. Informed consent, data minimisation, and defence in depth

The acceptance criteria that implement these are in the Acceptance Criteria section (B, D, E). Summary of design intent: the consent page is a statutory disclosure moment before a third party collects biometric/document data, so it must precede any Persona redirect (click, no auto-redirect); the Action logs nothing beyond inquiry ID and outcome; each resource (website now, later APIs and MCP) enforces independently. Centralised authorization (FGA) is deferred.

### 6. Resource-server/audience boundary and where OSA claims attach

The durable boundary model lives in `docs/solutionArchitecture.md` Principle 8; this section applies it to Slice 2a.

- **Separate access tokens per audience: Community and Vault** (Principle 8). Community: `https://api.kitsunekollective.demo/community-lounge`; Vault: `https://api.kitsunekollective.demo/vault`. The base storefront has no access token (BFF: session-cookie, no resource server). Different statutory bases and assurance tiers warrant independent `aud` boundaries so a token for one cannot be replayed against the other; one audience's token or claim never satisfies another's resource.
- The namespaced claims (`osa/acr`, `osa/amr`, `osa/claims`, `osa/verification`, `osa/ivm`, `osa/last_attempt`) are set on the access token of whichever audience is being issued, derived at mint time from `app_metadata.osa`; never on the ID token.
- **Multiple audiences / MRRT.** Auth0 issues one access token per audience. Both audience tokens are acquired lazily without re-login through Multi-Resource Refresh Tokens ([MRRT docs](https://auth0.com/docs/secure/tokens/refresh-tokens/multi-resource-refresh-token)); the Next.js SDK v4 supports it (`getAccessToken({ audience, scope })`). Preconditions: first-party app, consent skipped on the API, Allow Offline Access, `offline_access` requested at login, each audience (with its status and gated scopes) in the application's `refresh_token.policies` (set via Management API; unlisted audiences silently fall back to the default audience, so test explicitly). Community therefore depends on MRRT being configured and on the first-time silent refresh working when the first login never requested the audience (tenant test). The step-up itself is a full `/auth/login` per audience and does not depend on MRRT. The guard treats "no token" as the level not held; this fails closed but would show page (i) to a verified user if MRRT breaks.
- **Vault and MCP.** `/vault` stays as the existing placeholder this sub-slice; configuration covers 18+ so it can be added later. The MCP server is its own resource server (Principle 7) and uses the same pattern as the website: read the token claims, and if unverified, start the same step-up.
- **Base storefront purchase** requires authentication only; no scope, no audience, no verification flow.

### 7. Page guard and `/community` content for this slice

The page guard decodes the token obtained by the SDK to read claims; this is acceptable for now (see signature verification under Accepted Gaps). `/community` requires `osa/claims['16plus_estimated'] === true`. Verified `/community` view for the first implementation: a generic "you now have access to the community" page; the social-feed mock UI is Slice 2b and follows once the mechanics work. `/vault` remains the existing placeholder; its guard, when wired, reads `osa/claims[VAULT_MIN_LEVEL]`.

### 8. Identity Inspector: informational, cached-only, server-projected token view

The header's Identity Inspector shows the signed-in user's own real token facts. It is informational and never decides, grants or denies anything; page guards (Decision 7) remain the only deciders. The durable rule is Principle 11 in `docs/solutionArchitecture.md`; this section is the slice-level contract.

**Data source.** A non-dev Route Handler `GET /api/identity` (storefront BFF). Not a Server Component prop (the header renders on every page and the layout persists across soft navigation, so the data would be decoded on every render and go stale after verification) and not a Server Action (a read is a GET; a route is directly testable). The inspector client component fetches it when the panel opens and again when the window regains focus while open. There is no hardcoded or illustrative state; the same route works in every deployment (no `NODE_ENV` branch). It replaces the temporary dev route `app/api/dev/token-claims`, which is deleted (one home for the allowlist).

**Side-effect policy: cached-only, never refresh.** The handler reads the session with `auth0.getSession()` (no network call) and collects every token already held in the session cookie for each audience: all `session.accessTokens[]` entries whose `audience` matches, plus `session.tokenSet` when its `audience` matches (a step-up login leaves the token there). The SDK can hold several cached tokens per audience (writes dedupe on audience plus exact normalised requested scope; reads use a looser superset match), so the reader never takes the first match: it picks deterministically the candidate with the greatest `expiresAt`, tie-broken by the decoded `iat`. The result is labelled "most recent cached token for this audience". It never calls `getAccessToken`, so opening the inspector cannot trigger an MRRT refresh exchange, an Action run, a Persona redirect, or any growth of the `__session` cookie (the inspector adds no bytes and writes no cookie; the 431 risk belongs to the persistence work in Decision 2 and is not worsened here). An audience with no cached token is reported `not_loaded` (the user has not visited that area yet); a cached token past `exp` is reported `expired` with its last-known claims; an opaque or unparseable payload is reported `not_loaded`, never a 500. All data is "cached, as of last refresh". `not_loaded` and `expired` are cache-state labels, not entitlement facts: the client never infers "unverified" from them. Tokens are refreshed only by the existing path (proxy on gated routes). Both audiences are read because reading the cache is free; they feed one merged identity view plus a secondary per-token list (see Contract).

**Contract.**

- `GET /api/identity`, session required. Unauthenticated: `401`, empty body, no detail. Any internal failure: `500`, body `{"error":"unavailable"}`, no detail. Success `200`. Headers on every response: `Cache-Control: no-store`, `Vary: Cookie`.
- Body: `{ "identity": { "source": "community" | "vault", "expired": boolean, "iat": number, "exp": number, "expires_in_s": number, "osa": { ... } } | null, "tokens": [ { "name": "community" | "vault", "audience": string, "status": "present" | "expired" | "not_loaded", "scope": string[], "iat": number, "exp": number, "expires_in_s": number, "osa": { ... } } ] }`. The merge is computed server-side in the pure projection module; the client never merges. `tokens` always lists both audiences in configured order, from `resolveGateConfig`; for `not_loaded`, only `name`, `audience` and `status`. A misconfigured `VAULT_MIN_LEVEL` does not affect this route (the Vault audience and scopes are fixed in the registry; if `resolveGateConfig` fails for the Vault entry, report it `not_loaded`).
- **Merged `identity` rule.** The user sees one identity. Its `osa` block is taken whole from a single token, never assembled field by field and never a union of booleans (a stale token must not outvote a fresher one, and mixing `claims` from one token with `acr`/`amr`/`verification` from another could show a combination no token ever carried). Per-audience candidate selection (greatest `expiresAt`, then `iat`; see Side-effect policy) runs first; the cross-audience merge then compares one chosen token per audience. Eligible for the merge: tokens whose status is `present` or `expired` AND whose `iat` is a finite, non-negative number no later than server time plus 5 minutes. A token with a missing, non-numeric, non-finite or negative `iat`, or one later than server time plus 5 minutes, is excluded from `identity` but stays in `tokens`; there is no fallback to `exp` for ordering. Ordering compares `iat` values to each other only (one tenant clock), never to the storefront clock; server time is used only for `expires_in_s` (clamped at 0) and the future-`iat` check. Source selection: greatest `iat`; ties go to a `present` token over an `expired` one, then to configured order (community before vault), then optionally to greatest `exp` as a final stable tiebreak. `source` (`community` | `vault`) is the only provenance exposed: no entry index, requested scope or session field. `source` names the winner; `expired` is true when the winner is past `exp`. If no token is eligible, `identity` is `null` and the panel shows the null-state text (nothing cached, or nothing usable for the merge). `identity` is a cache fact with the same "cached, as of last refresh" meaning as `tokens`; `null` and `expired` are cache-state, never entitlement facts, and the client never renders "unverified" from them. Because all `osa` data is minted from the same `app_metadata.osa`, tokens normally agree and the rule only matters for staleness (for example a Community token cached before verification alongside a fresher Vault token). Greatest `iat` can still pick a token that lags the true state (an Action write may not be reflected until the next token is minted; Open Question 9), so the view is always presented as the most recent cached token, never as the user's current status.
- `osa` projection (everything else under the namespace is dropped, unknown namespaced claims included): `claims` (the four booleans, each coerced to a strict boolean, missing = false), `acr` (string), `amr` (string array), `ivm` (string array), `verification` (array of `{ level, method, provider, verified_at }` only), `last_attempt` (`{ threshold, outcome }` only, enum-validated).

**Allowlist (server-side projection in a pure module; the client never sees more).** Per token entry (`identity` carries only `source`, `expired`, `iat`, `exp`, `expires_in_s` and `osa`; no `scope` or `audience`): `aud` (as `audience`), `scope` (split from the JWT `scope` claim, never from `AccessTokenSet.scope`), `iat`, `exp`, `expires_in_s` (computed from server time, clamped at 0), and the projected `osa` block. Never: any token string, header or signature, refresh token, raw ID token, `sub`, email, name, picture, `session.user`, `inquiry_id`, `template_id`, `verification_types`, or any field not listed. `sub` is excluded because nothing in the panel needs it (it equals the Persona `reference-id`). Principle 10 holds: nothing reads or computes an age; the panel shows only yes/no booleans and the provider-recorded method. The data is the user's own, from their own access token, rendered only to them over their own authenticated session.

**Projection guards.** Each projected field is validated and a failing guard omits the field or empties it; raw values are never passed through. `acr` is a bounded-length string. `amr` and `ivm` are arrays of bounded-length strings with a maximum count. `verification[].level`, `last_attempt.threshold` and `last_attempt.outcome` are checked against their enums. `verification[].method` and `provider` are bounded strings, and `verified_at` must be a date string.

**Display data never feeds a gate.** No gate or guard module (`session.ts#resolveVerification`, `gatedPage.ts`, `gatedRefresh.ts`, `proxy.ts`) imports the projection module; `designBoundary.test.ts` enforces it. The route sends `Cache-Control: no-store` and `Vary: Cookie` on 200, 401 and 500, and nothing logs the projection or the decoded payload.

**Rendering.** One merged identity view, not per-audience sections. States: signed out (401, or no session known: "Sign in to see your identity"; panel content is rendered only when signed in), loading, error (generic "could not load", retry), `identity` null (the exact text "Nothing loaded yet. Details appear here after you visit an area that uses them.", with no claim rows; absence of a cached token never renders as "unverified" or as lacking a level, and there is no default "Not held"), and `identity` present. Layout, top to bottom:

1. Header: "Identity Inspector" with the expiry (`expires_in_s`, or "expired" when `identity.expired`). No tier badge and no "highest level" (the 16+ and 18+ axes are incomparable).
2. Claims card: the exact line "Cached, as of last refresh" directly above the rows, then the four `osa/claims` booleans as a fixed four-row list (`16plus_estimated`, `16plus_verified`, `18plus_estimated`, `18plus_verified`), each row an icon plus the text "Held" or "Not held" (meaning never carried by colour or icon alone; "Not held" uses a neutral outline mark, not a red cross; never "Failed", "Denied", "blocked" or "ineligible"). "Not held" means only that the token read does not carry that level. The rows are a snapshot of one token (`identity.source`); they are not presented as a Vault-eligibility indicator, a level, or a cross-audience result, and no copy implies otherwise.
3. Last age check attempt row, only when `last_attempt` is present, in this plain-language section only (see below). `last_attempt` is audience-specific (the Action emits it only for that audience's own threshold and only when its level is unmet), so in the merged view it is labelled as relating to the source audience (for example "From your Community Lounge token") and never presented as account-wide. The raw `not_of_age` and `inconclusive` strings are never rendered anywhere, including under "Technical details" or "Token details".
4. Verification records (level, method, provider, date) with the retention line "Shown from your own session. We keep only the result, the method you chose, the provider and the date; the provider destroys the documents or images you submitted (s 63F(3)(a))." (the provider's stated practice; its wording must match the retention statement on page (i)). The line stays visible with the records, not hidden in a collapse.
5. Collapsible "Technical details" (closed by default): `acr` as its full URN, `amr` and `ivm` lists (empty shown as none).
6. Collapsible "Token details" (closed by default): one row per `tokens` entry with name, status (present / expired / not loaded), scope list, `aud` and expiry. This is the only place the per-token split appears.
7. Fixed caption: "This panel is informational. Each page decides access from its own token. It shows the most recent cached token, as of last refresh, and only your own details; it is not shared and is not your current status."

After verification the user lands back on the gated page (proxy has refreshed the token), and the next open or focus returns the new facts; no push mechanism and no inspector-initiated refresh exist. No call to action anywhere.

**`last_attempt` display (compliance condition).** The raw `not_of_age` and `inconclusive` enum values are never rendered; they stay in the API body only. One function in the client component (or projection) maps them through a closed lookup: `not_of_age` to "Age check not confirmed", `inconclusive` to "Age check could not be completed", and any unknown value to "Age check could not be completed" (the unknown value is never echoed). The row is labelled "Last age check attempt", the threshold is shown as "Check attempted: 16+" or "Check attempted: 18+", styling is neutral, and the secondary text reads "Used only to route you back to the right page. It does not decide access."

**Handling rules (compliance conditions).** The response, outcome and claims are never logged, sent to analytics, or placed in URLs. The panel offers no call to action and no link into an inquiry; the only route to Persona remains the step-up from page (i).

**Code placement.** The SDK read lives in `lib/auth/session.ts` (the only module importing the SDK, with `designBoundary.test.ts`) as a cached-token reader; the projection is a pure module (no SDK or Next.js imports) reusing `decodeJwtPayloadUnverified` and the `osaClaims.ts` constants. Decoding unverified is acceptable here because the output is display only and is never a gate input.

**Sign-off.** `osa-compliance-specialist`: approved subject to the display and handling conditions above, including the exact null-state text, the "Cached, as of last refresh" line above the claim rows, the single-token-snapshot framing, and the no-raw-outcome-strings rule. `oauth-oidc-jwt-specialist`: approved subject to the merged-identity source rule (whole-block, `iat`-only ordering with exclusion of invalid or future `iat`), the source-audience labelling of `last_attempt`, candidate-selection, projection-guard, cache-state and boundary conditions above. Open item, to be verified live and not assumed: that `session.accessTokens[]` together with `session.tokenSet` hold each audience's token after the step-up callback and after a proxy refresh.

## Acceptance Criteria

Mirrors `osa-compliance-specialist`'s criteria; the compliance sign-off wording follows them.

**A. Action validation.** The inquiry ID is read only from transaction metadata; the returning query string is ignored entirely, and missing or malformed metadata is refused. `reference-id` must equal `user_id`. The fetched template ID must equal the configured template for the attempted threshold. The inquiry must satisfy every `validateInquiry` condition in Decision 3: status `completed` AND age evidence. For selfie, the verification passed AND the named `selfie_age_threshold_comparison` check passed (that check is `not_required`, so inquiry status, verification status, or "all checks passed" is never sufficient). For ConnectID, the verification passed AND the inquiry field `connect_id_over_16` / `connect_id_over_18` is boolean `true` (the redirect-URL value is never evidence). The pass rule is method-agnostic: any verification carrying an affirmative age result yields a level, a verification type with no observed age-result location (currently government ID) yields none, and an inquiry with no affirmative result is `inconclusive` (fail closed). The 18+ selfie and ConnectID paths are PROVISIONAL until an 18+ inquiry is inspected; until then they are accepted only as the observed-equivalent of the 16+ rules. The threshold is re-derived server-side at `/continue` (deny if not derivable). Any failure or API error fails closed. A redirect occurs only per the Trigger rule; a plain login never starts an inquiry.

**B. Informed consent before any Persona redirect** (click required, no auto-redirect). Page (i) must state: the legal reason (OSA Part 4A for `/community`; Part 9 Class 2 for `/vault`); that Persona (a third party) collects biometric/document data; what is collected per method; that Persona destroys it and the site keeps only the verified flag, the method used, inquiry ID, and date (s 63F(3)(a)); that the method used is retained as a record of the user's choice and is not used to decide access; and that the user may decline and keep browsing Tier 0. Methods are shown as equal choices (selfie, government ID, ConnectID), exactly the methods the Persona templates offer. Consent is specific per method offered: the copy states, for each method, what is collected and by whom; if the template's method set changes, the copy changes with it, and the two are reviewed together. Page (i) does not promise that every offered method will be accepted and, while government ID has no observed age result, says plainly beside that option that it is not yet accepted in this demo and may not complete (criterion G). "Agree and proceed to verification" and "go back" carry equal weight, with no default-highlighted accept and no pre-ticked defaults. Consent is specific to each tier (16+ consent does not cover 18+) and to each attempt (earlier consent does not carry over to "check again"). `/vault` consent names 18+ and Class 2, and `/vault` copy describes a selfie result as an age *estimate*, never as "verified". Selfie must always be offered alongside government ID/ConnectID on 16+ templates (mandatory, Part 4A) and on 18+ templates as a conservative choice (Decision 4). Page (ii) wording is exactly as in Decision 2: it does not state or imply the user's age, does not say "too young", is non-punitive, and routes "check again" through page (i). Page (iii) is neutral. Unverified-user messaging on all pages (and the token's `osa/last_attempt`) discloses no more than necessary: no age, estimated age or band, no reason beyond "could not confirm / could not complete", and no outcome in URLs, query strings or logs. Page (ii) is built only once a failing run has been observed (Open Question 6); until then page (iii) serves every non-success outcome. *Parked requirements for a stronger-method page (not in the current page set):* non-punitive wording that never states or implies age; fresh, specific consent with the full page (i) disclosures; equal-weight proceed and go back; declining keeps Tier 0 and Tier 1 access.

**C. Gating only on gated scopes/audiences.** Plain login and Tier 0 are never gated and never reach Persona; a holder of the required level is never redirected.

**D. Data minimisation (s 63F(3)(a)).** The raw Persona response, and any biometric or document material in it (selfie/photo/video URLs, face data, similarity scores, estimated age), is never persisted and never logged; the Action extracts an allowlist only. Nothing is logged by the Action beyond inquiry ID and outcome. No actual age, date of birth or age band is read or held, even transiently; the only age input is a yes/no answer Persona already produced ([Principle 10](solutionArchitecture.md)). Stored `app_metadata` is minimal: no raw Persona response, no PII, and for the outcome record no age, date of birth, estimated age or band (`last_attempts` holds only outcome, inquiry ID, template ID, and time). The outcome is kept out of logs and never exposed outside the user's own authenticated session (no URLs or query strings); the token carries only `{ threshold, outcome }`.

**E. Defence in depth.** Page guard now; API and MCP independent validation later; one audience's claim must not satisfy another's.

**F. Accepted demo-scope gaps (recorded explicitly, not hidden):**

- No expiry or re-verification (s 63F(2) "current" only partly met): `verified_at` is audit-only; default token lifetime.
- No withdrawal-of-consent mechanism: a knowing departure from s 63F(2); production remediation is to add one.
- Token signature verification for bearer-accepting endpoints is not implemented now; it is a noted future requirement (required before any API or MCP endpoint accepts a bearer token).
- Persona-side data destruction is assumed, not verified.
- No retry limit or cooldown after a not-of-age outcome; a user may re-attempt until estimation passes. This weakens reasonable steps (s 63D) for 16+ and the s 108 restricted-access-system adequacy for 18+. Production remediation: rate-limit, cooldown, or step the user up to a higher-assurance method (government ID/ConnectID) after a failed estimation. The stored not-of-age record is deliberately not used to block.
- `/vault` accepts `18plus_estimated` (selfie-based facial age estimation). Whether this meets the Restricted Access System / age-assurance requirement of Part 9 s 108 for Class 2 material is undetermined and not asserted. Accepted for demo scope. Compounded by the absence of retry limits. Production remediation: set `VAULT_MIN_LEVEL` to `18plus_verified`, or obtain a determination that estimation is adequate, and add rate limits.
- Whether the user-linked `not_of_age` outcome and the method count as personal information under s 63F(3) is not determinable from the summary.
- `facliv` as the `amr` value for selfie age estimation is a loose fit (the only standard value available).
- **USER-RECORDED KNOWING DEPARTURE (decision of the user, 2026-10-14, demo/PoC scope; not a finding or approval of `osa-compliance-specialist`): government ID is offered on the live 16+/18+ templates while no government-ID yes/no age answer has been observed.** A completed government-ID check therefore yields no level and the user sees the neutral "could not complete" message. Compliance concerns, as raised: (a) s 63F(2) informed consent: a user is invited to hand over a government document for a step known not to succeed, and the "could not complete" message does not tell them why, so consent to that step is not meaningfully informed; (b) s 63F(3) data minimisation: a sensitive document is collected (and then destroyed by Persona) for no age-assurance outcome. Production remediation: hide the government-ID step until its yes/no age answer is observed and mapped (or map it before offering it). The follow-up before government ID can be accepted: configure the Persona dashboard age threshold on the `id_age_comparison` check (16 on the 16+ template, 18 on the 18+ template) and observe an under-age run failing. The Action must never compute age from a birthdate; run observation on a separate non-user-facing test template; when enabled, offer selfie alongside it (s 63DB(2)) with specific per-method consent.

**G. Government ID offered; NOT ACCEPTED until its yes/no age answer is observed (s 63DB, s 63F).** Government ID is in the live templates alongside selfie, so s 63DB(2) is engaged: selfie is always offered as the simultaneous non-government alternative on 16+ templates (and on 18+ by conservative choice). A government-ID completion yields no level and returns the neutral message until the Persona `id_age_comparison` check (dashboard threshold 16 on the 16+ template, 18 on the 18+ template) has been configured and an under-age run observed failing; only that yes/no answer is read, never a birthdate or age. It then maps to `*_verified`, method `government_id`. The Action never grants a level from `completed` or a `passed` verification status alone. Offering it before observation is the user-recorded knowing departure in criterion F, not a compliant design. Condition on that departure: page (i) must state plainly, next to the government-ID option, that government ID is not yet accepted in this demo and the check may not complete, and that the user can use selfie or ConnectID instead. ConnectID is treated as inside the s 63DB(1) restricted category until its accreditation is resolved (Decision 4, Open Question 3); selfie is always offered so a non-government route always exists.

## Review and Sign-Off

### Solution Architect Review

**Reviewer:** `solution-architect`. The technical shape is settled by the user's decisions (Action-orchestrated step-up, per-audience tokens, per-threshold configuration, minimal `app_metadata.osa`, mint-time two-axis closure, routing-only attempt record, claims minted on standard login). **SIGNED 2026-10-14 for `solution-architect` only (technical shape; not for `osa-compliance-specialist` or `project-owner`).** The final read-through of this note, `docs/solutionArchitecture.md` and the dependent Slice 2a documents is complete and re-confirmed for the method-agnostic pass rule and the mixed-set ruling (Decision 3); the design is internally consistent with them, with the `VAULT_MIN_LEVEL` fail-closed rule, and with the compliance signature below (government-ID departure excluded as the user's recorded departure). Both sign-offs are each limited to their own domain. This is a design-level sign-off; implementation sign-off is separate once built.

Conditions and items that remain open:
- Government ID: configure the `id_age_comparison` threshold and observe an under-age failing run before it can yield a level (Open Question 8); until then a government-ID completion is not accepted, and page (i) carries the plain warning beside the government-ID option (Decision 2, criterion G). Offering it is the user's recorded departure (criterion F), not a technical defect.
- `/vault` is not wired (Slice 3) until an 18+ selfie and 18+ ConnectID inquiry have been inspected (Open Question 4).
- Page (ii) is not built until a failing/under-age run is observed (Open Question 6).
- ConnectID accreditation fact (Open Question 3).
- Tenant tests (Decision 2, "Live-tenant verification items"; Open Questions 5, 9, 10).
- s 108 adequacy of `18plus_estimated` for Class 2: accepted gap, undetermined (Open Question 1; criterion F).
- `VAULT_MIN_LEVEL`: decided as `18plus_estimated`, missing/invalid fails closed (Decision 1); raising it requires the s 63DB scope check (Open Question 2).
- Approval of the implementation additionally requires the Action rework to be completed.

### Compliance Sign-Off

**Reviewer:** `osa-compliance-specialist`. **SIGNED 2026-10-14 for `osa-compliance-specialist` only (not for `solution-architect`), for criteria A–G and the "verified wins" and method-never-a-gate rules, with the government-ID departure EXPRESSLY EXCLUDED.** That departure (criterion F, last bullet; criterion G) is the user's knowing decision for demo/PoC scope and is NOT compliance-approved: my concerns under s 63F(2) and s 63F(3) stand unsoftened. The signature is conditional on page (i) carrying the plain warning required in criterion G. The paragraph below is my earlier position before the user's decision, retained for the concerns it states.

*Earlier position (superseded as to the decision, not as to the concerns):* Criteria A, B, D, E, F and the "verified wins" and method-is-a-log-never-a-gate rules are accepted as written. The single blocker is criterion G and Decision 3's template design: a method that cannot currently succeed must not be offered to users (s 63F(2) informed, specific consent; s 63F(3) data minimisation: a government document would be collected, then destroyed, for no age-assurance outcome, and the "could not complete" message does not tell the user why). Required to sign: (1) the live 16+/18+ templates offer selfie and ConnectID only; government ID is enabled on them only after an age result has been observed and mapped (Open Question 8); (2) government-ID observation runs happen on a separate non-user-facing test template; (3) criterion G, Decision 3 (Templates paragraph and consequence sentence), Decision 4, and criterion B (method list = the methods the live templates offer) are rewritten to match; when government ID is later enabled, s 63DB(2) is re-engaged (selfie stays offered alongside) and page (i) gains specific per-method consent for it. On receipt of those edits I will re-sign without further review of A, B, D–F. The user then insisted on offering it now; that is recorded as their knowing departure from s 63F(2)/(3) (criterion F), excluded from this signature. This is a design-level position for demo scope; implementation sign-off is separate once built.

Conditions that remain:
- The method is a log of what the user chose and never a gate input; selfie is always offered on 16+ templates (and 18+ by conservative choice), alongside any other method; consent/privacy copy discloses that the method used is retained.
- 18+ paths (selfie age check, `connect_id_over_18`) are PROVISIONAL until an 18+ inquiry is inspected; `/vault` must not be wired (Slice 3) before that inspection.
- Page (ii) is not built until a failing run is observed; page (iii) serves all non-success outcomes until then.
- Government ID is offered on the live templates by the user's recorded departure (criterion F); production requires hiding it until the `id_age_comparison` threshold is configured (16/18) and an under-age run is observed failing (Open Question 8). Meanwhile page (i) must carry the plain warning in criterion G, with specific per-method consent, selfie alongside (s 63DB(2)), equal weight, no pre-ticked default.
- ConnectID is treated as inside the s 63DB(1) restricted category until accreditation is resolved (Decision 4).
- Signature verification becomes mandatory before any API or MCP endpoint accepts a bearer token.

Accepted gaps (criterion F), accepted for demo scope only: no expiry or re-verification (s 63F(2) "current"); no withdrawal of consent (knowing departure from s 63F(2)); no retry limit or cooldown (weakens s 63D reasonable steps and s 108 adequacy); s 108 adequacy of `18plus_estimated` for Class 2 undetermined; Persona-side destruction assumed (s 63F(3)(a)); token signature verification deferred; personal-information status of the outcome record and method (s 63F(3)) undetermined; `facliv` loose fit.

- **s 63D (16+ for social media):** `/community` is an age-restricted social media platform (s 63C). The gate withholds the gated scope and denies the route without the claim; defence in depth applies as in criterion E. The absence of a retry limit weakens "reasonable steps" (criterion F).
- **s 63DB:** a Part 4A provision on the summary (§2.2), applying directly to the 16+ step, where selfie is always offered as the non-government alternative. That it is also active for the 18+ step is a conservative project assumption, and selfie is offered there too by design choice. The ruling rests on the summary, not statute text; ConnectID's Digital ID Act 2024 accreditation is an open fact, and until resolved ConnectID is treated as inside the s 63DB(1) restricted category (Decision 4).
- **s 63F:** Persona destroys raw biometric/document data; the site keeps only the verified flag, method, inquiry ID, and date (s 63F(3)(a)), plus the minimised outcome record (criterion D). Gaps in criterion F are accepted for demo scope.
- **Part 9 / s 108 (OPEN):** whether selfie-based estimation is an adequate Restricted Access System for 18+ / Class 2 content under s 108 is not resolved and not asserted. Naming a level `18plus_estimated` asserts nothing about adequacy. The current decision is `VAULT_MIN_LEVEL = 18plus_estimated`: `/vault` accepts either 18+ level (selfie yields `18plus_estimated`), recorded as an accepted risk under criterion F.

## Open Questions / Risks

**Open rulings and verification items (none are settled):**

1. **s 108 adequacy of selfie-based estimation for 18+ / Class 2 (OPEN).** Accepted risk under criterion F, weighted more heavily because of the no-cooldown gap. A hybrid (estimated, with a stricter Persona estimation margin or a cooldown) is a production remediation option for `persona-specialist` to assess.
2. **s 63DB scope ruling (recorded).** s 63DB is Part 4A on the summary; its application to the 18+ step is a conservative project assumption, resting on the summary rather than statute text. Raising the vault minimum to `18plus_verified` must not happen without a statutory check of s 63DB's scope: `government_id` is a restricted means, and `connectid` is inside the s 63DB(1) restricted category if accredited (Decision 4), so no route to `18plus_verified` is certainly non-government on the current method set. If s 63DB(2) applied to Part 9, a verified-only step could not comply; if it does not, a verified-only 18+ template is permissible provided the reliance is recorded as an accepted gap.
3. **ConnectID accreditation under the Digital ID Act 2024 (open fact, UNCONFIRMED).** Factual resolution: `connectid-specialist` (or the user) checks the ACCC Digital ID Accredited Entities Register and records the finding in `docs/slice2a-connectid-claim-review.md` (owned by `oauth-oidc-jwt-specialist`). The legal consequence for s 63DB(2) is `osa-compliance-specialist`'s and is stated in Decision 4 (assume accredited, i.e. inside the restricted category, until resolved). Not blocking: selfie is always offered.
4. **Method discoverability (partially settled).** Settled for selfie and ConnectID by verification type, observed on the 16+ template (read-only inspection via `scripts/persona-inspect/`); the `selfie => *_estimated`, `connectid => *_verified` mapping is observation-supported for 16+ and assumption-based for 18+ until an 18+ run is inspected. Still open for government ID (unobserved; see item 8).
5. **Tenant tests** listed under Decision 2 (removal calls, refresh behaviour, token caching, MRRT fallbacks, `refresh_token.policies` via Deploy CLI).
6. **Failure routing and page (ii) dependency (still conditional).** Routing is settled in Decision 2. Page (ii) stays gated on an observed failing run: until the Persona API is seen to return an affirmative "no" answer (Decision 3, outcome rules), page (ii) is NOT built and the neutral message (iii) is used for all non-success outcomes.
7. **Persona status semantics (evidenced).** Observation shows `completed` does not prove the age check passed: a `not_required` check can fail while the inquiry completes. The age outcome lives in the named selfie age check or the ConnectID inquiry field (Decision 3). No failing/under-age run has been observed.
8. **Government ID yes/no age check (untrusted; PROVISIONAL mapping).** The templates offer government ID. The pass rule is method-agnostic (Decision 3) and consumes only a Persona-produced yes/no answer. The only admissible government-ID rule is verification `passed` AND check `id_age_comparison` `passed` (Persona-side yes/no); age from the birthdate is rejected. Observed (read-only inspection): one inquiry held three `verification/government-id` entries (failed, failed, passed after in-flow retries); both failures were the required check `id_electronic_replica_detection` (`replica_detected`); there is no selfie in the government-ID path; a birthdate attribute exists on the verification and is never read; `id_age_comparison` is undocumented in the public Persona docs and was `passed`, with no reasons or metadata, on all three verifications including the two that failed overall, and its threshold is invisible to the Action. It therefore cannot be trusted yet, and until the follow-ups below are done a completed government-ID check yields no level (the check completes but is not accepted, with the neutral message). User follow-ups (not commit-blocking): (1) configure the age threshold of `id_age_comparison` in the Persona dashboard on both templates (16 on the 16+ template, 18 on the 18+ template); (2) generate one under-age government-ID run and confirm the check fails. Then set the `government_id` rule and mapping (`*_verified`, `osa/amr []`, `osa/ivm ["phy"]`). Mixed sets are evaluated per verification (Decision 3).
9. **`setAppMetadata` behaviour:** nested-merge behaviour is unverified (the Action writes the whole `osa` object from a local variable), and Action writes are not visible in `event.user` until the flow completes. Verify in the tenant.
10. **`returnTo` end-to-end:** the user returns to the originating page after verification (`solutionArchitecture.md` Principle 6); test during implementation.

**Post-build verification tasks (not blockers for the first Action build):**

- Inspect one 18+ selfie inquiry and one 18+ ConnectID inquiry (confirms the 18+ selfie check configuration and the `connect_id_over_18` field).
- Observe a failing/under-age run (confirms the `not_of_age` rules and unblocks page (ii)).
- Recommended, non-blocking: ask Persona support to document how `connect_id_over_16`/`connect_id_over_18` is populated.

**Known baseline behaviours (to fix in separate commits):** the Action's characterisation suite deliberately preserves two behaviours that differ from the design intent.

- A missing `PERSONA_API_KEY` still calls Persona with `Bearer undefined`; it fails closed only because Persona rejects the request. The intent is to refuse before fetching.
- `/continue` removes only the audience's own gated scopes, so a requested foreign gated scope (for example a Vault scope on the Community audience) is not removed there, whereas the execute path does remove it. Auth0 cannot grant another API's scopes for the audience, so the risk is low.

Implementation tasks (not done): move the Action into the repo at `auth0Tenant/actions/age-verification/` for Deploy CLI management; rework the Action per Decisions 1–3; rework page guards, comments, and `.env.example`.

## Implications for Implementation

- **`auth0-specialist`:** the Action is the only writer of `app_metadata.osa` and the only minter; rework it to this note: single-file Action layout (Decision 3), mint-only branch ahead of the gated branch, Trigger rule and decision table keyed on `event.resource_server.identifier` and `event.transaction.protocol`, per-threshold secrets, validation criteria A, `verifications[]` and `last_attempts` shapes with the clearing/ignore rules, whole-`osa` write from a local variable, single claims/precedence mint function used by both paths, four ACR URNs and AMR/`osa/ivm`, `osa/last_attempt` rule, `removeTargetScope` (with `removeScope` fallback, never `addScope`), nothing logged beyond inquiry ID and outcome; manage the Action in `auth0Tenant/actions/`; remove reliance on the built-in Persona connector; update the tenant steps document (status scopes, offline access and consent skip, grants including gated scopes, secrets, MRRT policies); run the tenant tests.
- **`persona-specialist`:** reflect the observed facts in Decision 3 in the Persona flow documents (one template per threshold, 18+ clone with `connect_id_over_18`, `reference-id` requirement, key-name styles); carry out the post-build verification tasks above (Open Questions 4, 6, 7, 8).
- **`connectid-specialist`:** update ConnectID documentation for the `*_verified` mapping and the 18+ template.
- **`storefront-engineer`:** `authorizationParameters` is audience-less (`openid profile email offline_access`); the same guard logic serves `/community` and `/vault`: `getAccessToken({ audience, scope })` with the status and gated scopes, then reads `osa/claims` and `osa/last_attempt`; guard states: verified or pages (i)–(iii), with `VAULT_MIN_LEVEL = 18plus_estimated` as config; pages per Decision 2 and criterion B (`/age-check-not-confirmed` is page (ii)); click-through to the SDK `/auth/login` with the audience and gated scopes; no return route, Management API client, or Persona key in the website; any guard code reading the method must not use it as a gate input; generic verified `/community` page; `/vault` placeholder unchanged.
- **`testing-strategist`:** test plan for four levels, closure, precedence, the decision table, and the mint-only branch, through the exported handlers.
- **`deployment-manager`:** status scopes, API settings, `refresh_token.policies` for MRRT, Action secrets, and Deploy CLI wiring (the Action is a single code file; no bundling).
- **`mcp-server-engineer` (later):** same pattern; independent validation including signature verification (Accepted Gaps).

## Implications for Slice 3

Slice 3 wires `/vault` using the `18plus` `THRESHOLDS` entry already in configuration, the Vault audience, `access:collectors_vault` and `status:collectors_vault`; no Action code-path change is required. The Vault audience is already in the client's `refresh_token.policies` (Slice 2a configures both audiences), and the `/vault` guard uses the same lazy `getAccessToken({ audience, scope })` flow as `/community`. It applies `osa/claims['18plus_estimated']`, and registers Vault-specific consent wording per criterion B.

## The Background Conversation (historical log)

*This section is a historical record of the reasoning that produced earlier versions of this design; where it differs from the sections above, the sections above are current.*

**ACR/AMR contract.** The group agreed early that the three-level model needed instantiating and that the lower-friction facial estimate was the natural Tier 1 path; `osa-compliance-specialist` confirmed s 63D requires only "reasonable steps". The initial plan to introduce only `16plus_estimated` was superseded when the user chose per-threshold templates offering all methods on both thresholds.

**Action vs route guard.** `storefront-engineer` first proposed a route-level check; `oauth-oidc-jwt-specialist` argued the logic must live at token issuance because the MCP path (Slice 3c) cannot run a route guard; `auth0-specialist` noted one Action serves every threshold. `solution-architect` chose the Post-Login Action. The user later reaffirmed Action-orchestrated step-up as final, with the website reading token claims.

**Trigger correction.** The user challenged the `acr_values` trigger on authentication-vs-authorization grounds; `oauth-oidc-jwt-specialist` confirmed against OIDC Core §3.1.2.1 and the project's own PRD §5.2 distinction between scope and assurance facts, and the trigger moved to requested scope/audience.

**ConnectID.** `connectid-specialist` initially cautioned that bank-backed identity is high-assurance for a social gate; `osa-compliance-specialist` pointed out s 63DB requires a non-government alternative alongside any government/Digital-ID path. ConnectID was deferred for documentation access, then the final decision offers selfie, government ID, and ConnectID as equal choices, which activates s 63DB(2).

**Data retention.** `osa-compliance-specialist` confirmed the inquiry ID is a non-PII reference, so keeping it with method and date is consistent with s 63F; the final record shape adds template and verification-type metadata but no PII.

**Method claims and failure UX.** The user accepted the method claims (`osa/ivm`, with `connectid` as an agreed unregistered value instead of an `x-` AMR value) on the condition that the specialists agree; `oauth-oidc-jwt-specialist` agreed with the `connectid` modification and `osa-compliance-specialist` had no objection, subject to the method never being a gate input. The user decided the unverified-page UX and the routing-only attempt record; `osa-compliance-specialist` constrained the record to outcome only (no age data) and the token to the minimum routing needs.

**Estimated/verified at 18+ and standard login.** The user decided that 18+ carries the same estimated/verified split as 16+ (derived from verification type) and that a plain login never starts a Persona inquiry while returning users flow straight to gated content with no consent page. `oauth-oidc-jwt-specialist` showed the levels form two axes rather than a chain (so "highest held level" is undefined and claims are the union of closures) and recommended the non-gated status scope; the user then specified uniform lazy MRRT acquisition for both audiences, with an audience-less login; `auth0-specialist` supplied the Action API specifics, tenant requirements and the module layout.
