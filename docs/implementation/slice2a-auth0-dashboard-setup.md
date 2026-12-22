# Slice 2a Auth0 Dashboard Setup: Age-Verification Step-Up (Community 16+, Vault 18+ configured)

**Owner:** `auth0-specialist`. **Scope:** the hands-on, ordered tenant and Persona-dashboard configuration for the Slice 2a age-verification Action, plus the live-tenant test checklist the user runs. **Must NOT contain:** design rationale or the Action's production source. For why, see `docs/implementation/slice2a-design-note.md` (Decisions 1-3, 6; mint rule and decision table in Decision 1 and 2); for the durable principles see `docs/solutionArchitecture.md` (Principles 4, 8, 9); for Persona API facts see `docs/implementation/slice2a-persona-flow-confirmation.md` and `docs/implementation/slice2a-persona-verification.md`.

**Status:** Tenant steps below are for the user to perform by hand. Items marked **unverified** are either design assumptions awaiting a tenant test or Auth0 details not confirmed in Auth0 docs. The Action exists at `auth0Tenant/actions/age-verification/age-verification.js` and is deployed to the tenant. The inquiry-creation redirect described in Step 7 (create via the Persona API, redirect to the Auth0 integration endpoint) is the pending implementation; the checklist in Step 9 is run against it.

---

## What this configures

One threshold-parameterized Post-Login Action ("Age Verification") that:

- runs on every login and refresh exchange, but redirects to Persona only for an interactive login that requests a gated scope for a level the user does not hold. The redirect is preceded by a Persona API call that creates the inquiry (`reference-id` = Auth0 `user_id`), and its target is Persona's Auth0 integration endpoint (Step 7);
- is the only writer of `app_metadata.osa` and the only minter of the `osa/*` access-token claims (`osa/claims`, `osa/last_attempt`) and of the display-only ID-token claim `osa/record`;
- grants or withholds the gated scopes with `api.transaction.removeTargetScope` (never `addScope`).

The storefront login is audience-less (`openid profile email offline_access`); both audience tokens are acquired lazily through Multi-Resource Refresh Tokens (MRRT). Two audiences, each with a non-gated status scope and gated scopes:

| Audience (API identifier) | Threshold | Status scope (non-gated) | Gated scopes |
|---|---|---|---|
| `https://api.kitsunekollective.demo/community-lounge` | `16plus` | `status:community_lounge` | `read:community_lounge`, `write:community_lounge` |
| `https://api.kitsunekollective.demo/vault` | `18plus` | `status:collectors_vault` | `access:collectors_vault` |

Required level per gated audience (the level the Action's decision table checks; closure per design note Decision 1 means a stronger holder also satisfies it): Community requires `16plus_estimated`; Vault requires `18plus_estimated` (`VAULT_MIN_LEVEL = 18plus_estimated`, user decision), so a holder of either `18plus_estimated` or `18plus_verified` is granted `access:collectors_vault` with no Persona redirect, and no stronger-method step is configured.

---

## Prerequisites

- Auth0 Dashboard access (create APIs, Actions, edit applications) and a Management API token (or the Auth0 CLI authenticated to the correct tenant) for Step 5.
- The storefront application's Client ID. It must be a first-party application (confirmed requirement for MRRT: [MRRT limitations](https://auth0.com/docs/secure/tokens/refresh-tokens/multi-resource-refresh-token#limitations)).
- Persona: an API key, plus ONE inquiry template per threshold (16+ and 18+), each carrying all methods (selfie, ConnectID, government ID) as equal choices (s 63DB; design note Decisions 3-4, "Templates"). Precondition in the Persona dashboard: the 18+ template is a clone of the 16+ template with the extra template field `connect_id_over_18`. Template ID discovery is `persona-specialist`'s task.
- Confirm the tenant you are about to edit matches `AUTH0_DOMAIN` in `auth0Tenant/.config.json` before changing anything.

## Step 0: Precondition check - built-in Persona connector removed

The tenant's built-in/Marketplace Persona integration must not be bound to the Post-Login flow (the custom Action is the only mechanism and the only writer of `app_metadata.osa`; design note Decision 1).

1. Dashboard: **Actions > Triggers/Flows > Login**.
2. Confirm no Persona (Marketplace) Action remains in the flow. The user reports this is already done; verify, do not assume.
3. Delete any older custom "Persona 16+ Verification Gate" Action or unbind it. Its code (single `PERSONA_TEMPLATE_ID`, `outcomes[]` walk, flat boolean `app_metadata`) no longer matches the design and must not run alongside the new Action.
4. Existing PoC test users may carry old flat `app_metadata` keys (`16plus_estimated`, `16plus_estimated_inquiry_id`, and similar). There is no migration code: delete those keys or re-verify the users (design note Decision 1).

## Step 1: Create the two APIs with status and gated scopes

Dashboard: **Applications > APIs > Create API**. Create each API with the identifier in the table above, signing algorithm RS256.

For each API, **Permissions** tab, add:

- Community: `status:community_lounge`, `read:community_lounge`, `write:community_lounge`
- Vault: `status:collectors_vault`, `access:collectors_vault`

The status scopes are never gated: requesting one never causes a Persona redirect. The guard always requests it together with the gated scopes so a token is always obtainable and the Action always runs (design note Decision 1, Scopes).

If you enable **RBAC** on either API, note that target scopes are filtered by RBAC and App Access Permissions after Actions finish and unauthorized scopes are silently dropped ([Handling Scopes in Actions](https://auth0.com/docs/customize/actions/handling-scopes-in-actions)). Whether RBAC should be on for these APIs is **unverified**; the design relies on the client grant (Step 3), not role assignment. Leave RBAC off unless a test shows a need.

## Step 2: Allow Offline Access and skip consent on both APIs

For each API: **Settings > Access Settings**:

- **Allow Skipping User Consent**: on (first-party applications then skip the consent dialog).
- **Allow Offline Access**: on (applications may ask for refresh tokens for the API).

Both settings confirmed in [API settings](https://auth0.com/docs/get-started/apis/api-settings#access-settings) and [skip consent](https://auth0.com/docs/get-started/applications/third-party-applications/user-consent-and-third-party-applications#skip-consent-for-first-party-applications). MRRT requires the skip-consent setting. A login confirmation prompt may still appear for non-verifiable callback URIs such as `localhost`; if it appears during local testing, that is the documented exception, not a misconfiguration.

## Step 3: Client grants including the gated scopes

Authorize the storefront application against both APIs and include every scope, status and gated. If a gated scope is missing from the grant, Auth0 removes it regardless of what the Action does and the user can never pass the gate.

1. Dashboard: **Applications > APIs > (API) > Application Access** (or the application's **APIs** tab; exact Dashboard path **unverified**, tenant UI varies).
2. Authorize the storefront application for the API and tick all scopes listed in Step 1 for that API.
3. Repeat for the second API.

## Step 4: Audience-less login and `offline_access`

The storefront login requests `openid profile email offline_access` with no `audience`, so no audience token is issued at login and the Action sees no gated scope. `offline_access` must be requested so a refresh token is issued (the MRRT precondition). This is a storefront code change (`authorizationParameters`, `storefront-engineer`), listed here so the tenant and code agree. Application settings to check: **Applications > (storefront) > Settings > Advanced Settings > Grant Types** includes Refresh Token, and refresh token rotation/expiry per your tenant defaults.

## Step 5: MRRT `refresh_token.policies` for both audiences

Both audience tokens are acquired through a refresh exchange, so both audiences, each with its status and gated scopes, must be listed in the application's refresh token policies. Policy scopes must be equal to or narrower than the scopes defined on the API, and the audience must match an existing API or the exchange silently ignores the entry ([Configure applications for MRRT](https://auth0.com/docs/secure/tokens/refresh-tokens/multi-resource-refresh-token/configure-and-implement-multi-resource-refresh-token#configure-applications-for-mrrt)).

Check first (read-only):

```
auth0 api get "clients/{client_id}" -q "fields=name,refresh_token" -q "include_fields=true"
```

If `refresh_token.policies` already lists both audiences below with the status and gated scopes shown, no PATCH is needed. Only if the policies are absent or wrong, apply the PATCH. The Auth0 docs describe configuring policies through the Management API ([Configure and implement MRRT](https://auth0.com/docs/secure/tokens/refresh-tokens/multi-resource-refresh-token/configure-and-implement-multi-resource-refresh-token)) and do not mention a Dashboard control, yet in this tenant the Dashboard wrote them.

Management API (confirmed form), `PATCH /api/v2/clients/{clientId}`:

```json
{
  "refresh_token": {
    "policies": [
      { "audience": "https://api.kitsunekollective.demo/community-lounge",
        "scope": ["status:community_lounge", "read:community_lounge", "write:community_lounge"] },
      { "audience": "https://api.kitsunekollective.demo/vault",
        "scope": ["status:collectors_vault", "access:collectors_vault"] }
    ]
  }
}
```

Notes:

- Send the existing `refresh_token` settings (`rotation_type`, `expiration_type`, lifetimes) in the same PATCH if you are not sure PATCH merges the object; whether a partial `refresh_token` object preserves other fields is **unverified**. GET the client first and carry its values.
- The Dashboard has a **Multi-Resource Refresh Token > Edit Configuration** section on the application page (shown in Auth0's My Account API docs). In this tenant it wrote the policies for both audiences; otherwise use the Management API.
- Management API itself cannot be a policy audience (documented limitation).
- **Deploy CLI and `refresh_token.policies`:** the Deploy CLI exports `refresh_token.policies` on the client and its import schema accepts them, so `auth0Tenant/clients/Kitsune Storefront.json` carries both audiences. A dry run against the tenant shows them unchanged. Whether an applied import writes them is unverified (checklist item 12); the Management API call remains the source of truth until then.
- An audience missing from the policies silently falls back; test explicitly (checklist item 9).

## Step 6: Action secrets

The Action is created in Step 7; add these secrets in its **Secrets** panel (Actions secrets are the only externalized-value mechanism; design note Decision 3):

| Secret | Value |
|---|---|
| `PERSONA_API_KEY` | Persona API key (sandbox or production; matches the template environment) |
| `PERSONA_TEMPLATE_ID_16PLUS` | `itmpl_...` for the 16+ inquiry template |
| `PERSONA_TEMPLATE_ID_18PLUS` | `itmpl_...` for the 18+ inquiry template |
| `VAULT_MIN_LEVEL` | REQUIRED, no default: `18plus_estimated`. Minimum level for the Vault gate (design note Decision 1, "Consumer check"). Allowed: `16plus_estimated`, `18plus_estimated`, `16plus_verified`, `18plus_verified` (the four level names). If missing, empty or unrecognised the Vault gate fails closed: gated Vault scopes withheld, claims minted all-false, no Persona redirect. Community is unaffected. |

No new secrets are needed for the inquiry-creation call. `PERSONA_API_KEY` and the per-threshold template secrets are read in `onExecutePostLogin` (to create the inquiry) as well as in `onContinuePostLogin` (to retrieve it).

No domain secret is needed: the `auth0-domain` value passed to Persona comes from `event.request.hostname` (documented in the [Post-Login event object](https://auth0.com/docs/actions/reference/post-login/post-login-event-object); the hostname used for the authentication flow, so it also follows a custom domain; marked optional in the docs, so the Action fails closed if absent).

The website has its own `VAULT_MIN_LEVEL` env var (`storefront/.env.example`). It must hold the same value as the Action secret; drift in either direction fails closed.

Template IDs are not sensitive; they are secrets only because Actions have no other configuration mechanism. Auth0 never shows a saved secret value again; replace to change. Adding another threshold later is one new secret plus one `THRESHOLDS` entry, no code-path change.

## Step 7: Persona dashboard configuration

For the Action's redirect and `/continue` return:

1. No Persona redirect-URI or allowed-domain configuration is part of the flow; nothing to add in the Persona dashboard for the return trip.
2. The Action creates the inquiry through the Persona API (template ID for the threshold, `reference-id` = Auth0 `user_id`; mandatory, because the reference-id exists on an inquiry only if supplied at creation and `validateInquiry` rejects an inquiry without it). It stores the inquiry ID in transaction metadata, then calls `api.redirect.sendUserTo` to `https://withpersona.com/integrations/auth0-verify` with query params `inquiry-id` and `auth0-domain` (= `event.request.hostname`). Persona's endpoint returns the user to `https://<domain>/continue` with Auth0's `state`. The redirect is guarded by `api.redirect.canRedirect()`; the create call has a timeout and fails closed. Parameter names are hyphenated; wire detail in `docs/implementation/slice2a-persona-flow-confirmation.md`.
3. Confirm both templates are in the environment matching the API key, and that both offer selfie, government ID and ConnectID (the 18+ template being the 16+ clone plus `connect_id_over_18`; see Prerequisites).
4. How the Action decides pass or fail is defined by the `validateInquiry` rules and verification-set table in design note Decision 3 ("Level computation"), not restated here. How a government-ID verification is treated is set by the same per-verification rule in the design note (Decision 3, criterion G); no government-ID step is removed from the templates. Remaining Persona-side open items (design note Open Questions 4, 6, 7, 8) are resolved by the user's read-only inspection via `scripts/persona-inspect/`.
5. Follow-up (not a commit blocker): the government-ID age check (`id_age_comparison`) must have its minimum age configured on the templates (16 on the 16+ template, 18 on the 18+ template) before government ID can be accepted, and an under-age government-ID run should be generated to see it fail. Checklist: `docs/implementation/slice2a-persona-verification.md`.

## Step 8: Deploy and bind the Action

**Action source:** `auth0Tenant/actions/age-verification/age-verification.js`, a single CommonJS file exporting `onExecutePostLogin` and `onContinuePostLogin`, with no npm dependencies (so no `dependencies` entry is needed). It reads `event.secrets` (`PERSONA_TEMPLATE_ID_16PLUS`, `PERSONA_TEMPLATE_ID_18PLUS`, `PERSONA_API_KEY`, `VAULT_MIN_LEVEL`) and `event.request.hostname`. Tests are in `auth0Tenant/actions/age-verification/test/`. Run them with `cd auth0Tenant/actions/age-verification && npm test` (the lint step reports SKIPPED because no linter is installed; then a load/ReferenceError smoke, the node:test suite and the mutation script).

Behaviour is defined by the design note, not restated here: the mint rule and claim table (Decision 1), the Trigger rule and decision table (Decision 2), the `verifications[]` and `last_attempts` shapes (Decision 1), and validation criteria A (Acceptance Criteria). Properties the final code must show, checkable on review:

- The mint-only branch (no gated scope requested, or level already held, or `protocol === 'oauth2-refresh-token'`) is evaluated ahead of the gated branch in `onExecutePostLogin`.
- The redirect is guarded by the protocol check and `api.redirect.canRedirect()`; the audience comes from `event.resource_server.identifier`; failure to derive audience or required level fails closed.
- The inquiry is created via the Persona API with a timeout (fails closed on error or timeout), `reference-id` = Auth0 `user_id`; the inquiry ID is stored in transaction metadata and the redirect target is `https://withpersona.com/integrations/auth0-verify?inquiry-id=...&auth0-domain=...`.
- A gated scope not earned is removed with `api.transaction.removeTargetScope(scope)` (confirmed: updates `target_scopes` in real time, [reference](https://auth0.com/docs/actions/reference/post-login/post-login-api-object#api-transaction-removetargetscope-scope)); `api.accessToken.removeScope` is a fallback only; `addScope`/`addTargetScope` is never used.
- One mint function computes all claims and is called by both the "already held" and "just verified" paths. The access token carries only `osa/claims` and `osa/last_attempt`, under the `https://claims.kitsunekollective.demo/osa/` namespace. The ID token carries only the display-only `https://claims.kitsunekollective.demo/osa/record`, set with `api.idToken.setCustomClaim`: an array of at most 8 records with six keys each (`level`, `method`, `provider`, `verification_types`, `verified_at`, `inquiry_id`), absent when there are none, never containing `template_id` or `last_attempt`. The storefront's `beforeSessionSaved` hook keeps it in `session.user`. Literal `acr`/`amr` are never set. This needs no Dashboard setting changes.
- The whole `app_metadata.osa` object is built from a local variable and written once with `api.user.setAppMetadata`.
- Two Persona API requests per verification: one to create the inquiry in `onExecutePostLogin`, and one `GET /api/v1/inquiries/{id}?include=verifications` in `onContinuePostLogin` (fetching verifications individually adds nothing; confirmed by the user's run).
- The Action reads only yes/no signals Persona has already produced, and never reads, computes, stores or logs an actual age, date of birth or age band, not even in memory (design note Decision 3, "Method-agnostic pass rule"; Principle 10 in `docs/solutionArchitecture.md`).
- The raw Persona response is never persisted or logged: the Action extracts an allowlist only and logs nothing beyond inquiry ID and outcome (design note Decision 3, "Data minimisation in the Action").

Illustrative only (not production code; shows ordering and the two API calls):

```javascript
// ILLUSTRATIVE - the real code lives in auth0Tenant/actions/age-verification/age-verification.js
// (shows ordering only)
exports.onExecutePostLogin = async (event, api) => {
  // audience -> threshold, held closure, required level; any failure to derive them fails closed
  const mintOnly = held || !requiredLevel || !wantsGated ||
    event.transaction.protocol === 'oauth2-refresh-token' || !api.redirect.canRedirect();
  if (mintOnly) {                                       // mint-only branch FIRST
    removeScopes(api, gatedToRemove(threshold, requested, !held));
    setClaims(api, osa, ctx);                           // single mint function
    return;
  }
  const inquiryId = await createInquiry(event, threshold); // POST, timeout, null on any failure
  if (!inquiryId) { /* withhold gated scopes, mint all-false claims, return */ }
  api.transaction.setMetadata('persona_inquiry_id', inquiryId);
  api.redirect.sendUserTo('https://withpersona.com/integrations/auth0-verify',
    { query: { 'inquiry-id': inquiryId, 'auth0-domain': event.request.hostname } });
};
```

Deploy and bind:

1. Dashboard: **Actions > Library > Build Custom** (trigger **Login / Post Login**), paste the content of `age-verification.js` as the Action code, add the Step 6 secrets, then **Deploy**.
   Deploy CLI: `auth0Tenant/` is a deployable Deploy CLI directory-format config (`a0deploy import -c <config.json> -i auth0Tenant`) holding the storefront client, the two resource servers, their client grants, the Age Verification Action (`actions/Age Verification.json`, referencing `actions/age-verification/age-verification.js`) with the post-login trigger binding (`triggers/triggers.json`, the Action is the only bound one), the database connection and the few tenant settings the flow relies on (`tenant.json`). Action secrets are keyword placeholders (`##PERSONA_API_KEY##`, `##PERSONA_TEMPLATE_ID_16PLUS##`, `##PERSONA_TEMPLATE_ID_18PLUS##`, `##VAULT_MIN_LEVEL##`) resolved from `AUTH0_KEYWORD_REPLACE_MAPPINGS` in the gitignored `auth0Tenant/.config.json`; see `auth0Tenant/example.config.json` for every key ([keyword replacement](https://auth0.com/docs/deploy-monitor/deploy-cli-tool/keyword-replacement)). `AUTH0_ALLOW_DELETE` stays `false` so a deploy never removes the other tenant objects. Preview first with `a0deploy import -c <config.json> -i auth0Tenant --dry-run` (read-only; it lists the tenant objects outside this config as `DELETE *`, which `AUTH0_ALLOW_DELETE: false` suppresses). The Deploy CLI exports resource servers with an `anonymous_user` subject-type policy (`deny_all`) that its own import schema rejects, so it is omitted from `resource-servers/`.
2. **Actions > Triggers/Flows > Login**: drag the deployed Action into the flow and **Apply**. Only one age-verification Action must be bound (Step 0).

---

## Step 9: End-to-end verification checklist and live-tenant tests

You run these. Every item is **unverified** until you run it and record the result. Items map to the design note's live-tenant verification items (Decision 2) and open items (Open Questions 5, 9, 10). Inspect the **access token** for each audience, e.g. via a JWT decoder; the ID token is checked separately in items 17 and 23.

| # | Test | Expected | Result |
|---|---|---|---|
| 1 | Plain login (audience-less, `offline_access`) | No Persona redirect, no consent page, no audience token issued | unverified |
| 2 | First-time silent refresh for an audience the first login never requested (Community, then Vault) | `getAccessToken({ audience, scope })` returns a token via MRRT | unverified |
| 3 | Verified user, refresh exchange | Gated scope granted, all-true closure claims, no redirect, no consent page | unverified |
| 4 | Unverified user, refresh exchange | Gated scope withheld, all-false `osa/claims`, `osa/last_attempt` present when one is recorded, no redirect attempted | unverified |
| 5 | Refresh exchange behaviour | Action runs, `event.transaction.protocol` is `oauth2-refresh-token`, `app_metadata` is current | unverified |
| 6 | Gated scope via `/auth/login` by an unverified user | Persona redirect fires (16+ template for Community, 18+ template for Vault) | unverified |
| 7 | `removeTargetScope` versus `removeScope` | Record the observable effect of each on the issued `scope` | unverified |
| 8 | `event.transaction.requested_scopes` contents during a refresh | Record what the Action sees | unverified |
| 9 | Audience missing from `refresh_token.policies` | Record the fallback behaviour | unverified |
| 10 | Stale cached token after verification | Whether the SDK cache serves a stale token and whether `refresh: true` fixes it | unverified |
| 11 | `setAppMetadata` nested-merge, and visibility of Action writes in `event.user` mid-flow | Whole-`osa` write behaves as designed | unverified |
| 12 | `refresh_token.policies` via Deploy CLI | Applied import writes both audiences (export and dry-run schema check pass) | unverified (apply not run) |
| 13 | MRRT when the first login never requested the second audience | Token issued for second audience | unverified |
| 14 | `returnTo` end-to-end | User returns to the originating page after verification | unverified |
| 15 | Full Persona round trip (16+): complete selfie inquiry | `/continue` validated, `verifications[]` appended, claims minted, `/community` renders | unverified |
| 16 | Non-success outcomes (abandon, decline, expired) | No verified write, `last_attempts` per design, neutral failure page, gated scope withheld | unverified |
| 17 | ID token and `/userinfo` | The ID token carries only `osa/record` under the osa namespace (no `osa/claims`, `osa/last_attempt`); `/userinfo` carries no `osa/*` claims; no literal `acr`/`amr` on any token | unverified |
| 18 | No claim leakage across audiences | A Community token does not satisfy Vault and vice versa | unverified |
| 19 | Vault gate with `18plus_estimated` and with `18plus_verified` holders (refresh and interactive) | Both granted `access:collectors_vault`, no redirect; a `16plus`-only holder is redirected to the 18+ template | unverified |
| 20 | Inquiry created with `reference-id` = Auth0 `user_id` | The inquiry created by the Action shows it in Persona; `validateInquiry` accepts the inquiry | unverified |
| 21 | `VAULT_MIN_LEVEL` secret behaviour | With it unset the Vault scope is withheld and no Persona redirect occurs; with `18plus_estimated` an unverified user requesting the Vault scope is redirected to Persona | unverified |
| 22 | `getAccessToken` during Server Component render | Persists the refreshed token set (otherwise every render refreshes, and with refresh-token rotation a rotated token can be lost); verify a verified user is not shown the interstitial after a refresh | unverified |
| 23 | After redeploying the Action: log in fresh, open `/auth/profile`, and decode an access token for each audience | `/auth/profile` shows only the default claims plus `osa/record`; each access token carries only `osa/claims` and `osa/last_attempt` under the osa namespace | unverified |

## Step 10: Demo Reset - Management API access (demo only, optional)

The Identity Inspector's "Demo Reset" section clears the signed-in user's own verification record so verification can be re-run. It calls the Auth0 Management API from the storefront with an existing machine-to-machine client; the rationale and boundary are in `docs/implementation/slice2a-design-note.md`. Without these steps the section's buttons answer "Demo Reset is not set up on this server" and nothing changes.

1. Dashboard > Applications > the existing M2M client > Settings > Advanced Settings > Grant Types: enable **Client Credentials**.
2. Dashboard > Applications > APIs > **Auth0 Management API** > Machine to Machine Applications: authorize that client and grant the permissions `read:users` and `update:users`.
3. If the first Demo Reset call fails with an insufficient-permissions error (HTTP 403), also grant `read:users_app_metadata` and `update:users_app_metadata`. Add them only in that case.
4. Copy the client's Client ID and Client Secret into `storefront/.env.local` as `AUTH0_MGMT_CLIENT_ID` and `AUTH0_MGMT_CLIENT_SECRET` (names listed in `storefront/.env.example`). These are server-only values: never `NEXT_PUBLIC_`, never committed.
5. Restart the storefront dev server so the new environment is read.

Free-tier Management API rate limits are low; Demo Reset disables its buttons while a request runs and shows a "wait a few seconds" message on a 429.

## Logout, SSO and local development

- The storefront logout route is `/auth/logout`.
- The application's **Allowed Logout URLs** must include the exact `APP_BASE_URL` origin; for local development that is `http://localhost:3000`.

## Troubleshooting

- **Gated scope missing though the user is verified:** check Step 3 (grant includes the gated scope), Step 5 (scope in the policy for that audience), and RBAC (Step 1). Target scopes are filtered by grant and RBAC after Actions finish and unauthorized scopes drop silently.
- **Refresh returns the wrong audience or no token:** the audience is missing from `refresh_token.policies`, the API lacks Allow Skipping User Consent or Allow Offline Access, the app is not first-party, or `offline_access` was not requested at login. Policies for unknown audiences are silently ignored.
- **Persona redirect loop:** `onContinuePostLogin` reads the inquiry ID only from `event.transaction.metadata` (the returning query string is ignored). Confirm the metadata was set before the redirect, only one age-verification Action is bound, and `onContinuePostLogin` is exported and deployed; check Action logs.
- **User does not return to Auth0 after Persona:** check that `auth0-domain` equals `event.request.hostname` and that the inquiry ID was stored in transaction metadata before the redirect (Step 7).
- **Persona API 401/400/404:** wrong key environment; missing `Persona-Version` header; endpoint must be `https://api.withpersona.com/api/v1/inquiries/{id}?include=verifications` (`docs/implementation/slice2a-persona-flow-confirmation.md`).
- **No `osa/claims` on a token:** you are inspecting the ID token (it carries only `osa/record`), or the token came from a request that matched no gated scope and was minted from an empty record (claims all false is correct for a never-verified user).
- **Redirect on a refresh:** impossible by design; the Trigger rule must exclude `oauth2-refresh-token`. If seen, the protocol check is wrong.

## References

- `docs/implementation/slice2a-design-note.md`; `docs/solutionArchitecture.md` Principles 4, 8, 9
- `docs/implementation/slice2a-persona-flow-confirmation.md`; `docs/implementation/slice2a-persona-verification.md`
- Auth0: [Handling Scopes in Actions](https://auth0.com/docs/customize/actions/handling-scopes-in-actions), [Post-Login API object](https://auth0.com/docs/actions/reference/post-login/post-login-api-object), [Post-Login event object](https://auth0.com/docs/actions/reference/post-login/post-login-event-object), [MRRT](https://auth0.com/docs/secure/tokens/refresh-tokens/multi-resource-refresh-token), [Redirect with Actions](https://auth0.com/docs/customize/actions/flows-and-triggers/login-flow/redirect-with-actions), [API settings](https://auth0.com/docs/get-started/apis/api-settings)
