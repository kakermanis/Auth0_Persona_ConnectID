# Test Plan — Slice 2a-ii: Gated-Route Guard and Action-Orchestrated Step-Up

**Owner:** `testing-strategist`. **Scope:** test strategy, boundaries, TDD seams, blocked-test register, manual checklist, and the test-completeness gate for Slice 2a-ii (the website guard for `/community` and `/vault`, and the Post-Login Action that orchestrates step-up). Community content is Slice 2b; `/vault` content stays the placeholder. **Rationale:** the design and acceptance criteria A–F are in [`slice2a-design-note.md`](slice2a-design-note.md); durable rules are `docs/solutionArchitecture.md` Principles 4, 8, 9. This plan links to them and does not restate their reasoning. Section references like "Decision 2" are to the design note.

Test runner: `node:test`. Website: `storefront/package.json` `test` script (the glob currently covers `lib/store/*.test.ts lib/auth/*.test.ts app/api/...`; new guard/page test locations must be added to it). Action: `npm test` in `auth0Tenant/actions/age-verification/` runs `test/gates.js` (see Seam 2).

---

## 1. Boundaries and TDD seams

Website helpers are pure and test-first. The Action is one file exercised only through its two exported handlers; there are no separately importable Action units (see Seam 2). Wiring (SDK, Auth0, Persona) is tested last and thinly.

| Level | What | Dependencies |
|---|---|---|
| Unit (CI, now) | Website guard/claims helpers; page-selection logic | None external; fake token payloads |
| Integration (CI, now) | Action behaviour through `onExecutePostLogin` / `onContinuePostLogin` against fake `event`/`api` and a stubbed `fetch` (behaviour tests, golden matrix, invariants, mutations); pages + `session.ts` with a mocked `auth0` client | Hand-written fakes only |
| Manual, real tenant + Persona sandbox | Section 5 checklist | Real Auth0 tenant, Persona sandbox |
| E2E automated | Not planned (section 5) | |

### Seam 1 — Action level model (closure, precedence, mint), tested through the handlers

These are behaviour requirements on the Action's minted output. Coverage: `test/behaviour.test.js` (the `mint:` and `continue:` tables), the golden matrix with invariant I12 (a minted level must be held or newly earned via a Persona fetch), and mutation M12 (chain model, killed by golden cases). No level function is imported on its own.

The ordering model is two axes (assurance `estimated < verified`, threshold `16 < 18`), not a chain (Decision 1).

1. **Closure, exhaustive.** For each held level, assert exactly the satisfied set:
   - `16plus_estimated` gives {16e}.
   - `16plus_verified` gives {16v, 16e}.
   - `18plus_estimated` gives {18e, 16e} and **not** `16plus_verified`.
   - `18plus_verified` gives all four.
2. **Incomparable pair.** `16plus_verified` does not satisfy `18plus_estimated`, and `18plus_estimated` does not satisfy `16plus_verified` (two explicit cases). No test or code path may treat anything as a "highest held level"; closure (what is satisfied) and precedence (which record supplies provenance) are separate behaviours, asserted separately in the minted claims.
3. **`osa/claims` = union of closures, four booleans always present.** Cases: no records (all four present and false); each single level; `{16plus_verified, 18plus_estimated}` together gives all four true (the union, which neither alone produces); `{16plus_estimated, 18plus_estimated}` gives 16e and 18e only; order of `verifications[]` irrelevant; unknown level strings ignored; non-array/undefined input gives all-false.
4. **Provenance precedence** `18plus_verified > 18plus_estimated > 16plus_verified > 16plus_estimated` selects the entry that supplies `osa/acr`, `osa/amr`, `osa/ivm`. Cases: every pairwise combination; array order permuted; `{16plus_verified, 18plus_estimated}` picks `18plus_estimated` provenance (incomparable levels resolved by precedence, not by closure). Nothing in the gate path reads precedence (asserted by Seam 4's "No consumer-side hierarchy or provenance" tests, which pass claims only).
5. **ACR URN per level** matches the four URNs in Decision 1 exactly (`part4a:16plus:*`, `part9:18plus:*`). Absent when nothing is held (`osa/acr`, `osa/amr`, `osa/ivm` all absent).
6. **ACR regression.** User holds `18plus_verified`, requests the 16+ audience/gated scope (already satisfied). Minted ACR/AMR/ivm are those of the precedence entry (`18plus_verified` provenance), not of the requested threshold or a `THRESHOLDS`/`outcomes[0]` lookup. A second regression: user holds `16plus_estimated` and `18plus_estimated`, requests 16+; ACR is the `18plus_estimated` URN. The same fixture gives identical output via the "just verified" (`/continue`) and "already satisfied" (`/login`) paths; assert identical claims from both handlers.
7. **`osa/verification`** equals the real stored records only; closure-implied levels get no entry; `[]` when none.
8. **Method mapping (see section 4 for provisional flags).** `selfie` gives `osa/amr ['facliv']`, `osa/ivm` absent; `connectid` gives `osa/amr []`, `osa/ivm ['connectid']`; `method: null` gives `osa/amr []`, `osa/ivm` absent. `government_id` (`osa/amr []`, `osa/ivm ['phy']`) is a PROVISIONAL design-table value; its mint test uses a synthetic fixture marked PROVISIONAL and is blocked on observation (section 4). Method is never an input to `osa/claims` (same level via different methods yields identical claims; assert).
9. **Criterion G (explicit gate item, section 8 item 12).** Government ID is offered but has no observed age-result location, so it carries no affirmative result. A completed, `passed` government-ID inquiry with no other qualifying verification: inconclusive, no level, no `setAppMetadata` write of a level or `government_id` record, no verified mint, gated scope withheld, neutral page (iii) (assert at the handler, covering the validation outcome, the write and the mint, both thresholds). This is the regression that government ID cannot yield a level until observed. The `government_id` mint mapping (`*_verified`, `osa/amr []`, `osa/ivm ['phy']`) is exercised only by a PROVISIONAL synthetic fixture (section 4), blocked on observation.

### Seam 2 — Action layout, test entry point, trigger, config, Persona, handlers

**Layout and entry point (gate item, not optional).** The Action is one CommonJS file, `auth0Tenant/actions/age-verification/age-verification.js`, exporting only `onExecutePostLogin` and `onContinuePostLogin`; the tested file is the deployed file. There is no `src/`, bundler, build step or dependency-injection factory, and no separately exported pure module. Tests live in `test/`. Requirements:
- `npm test` runs `test/gates.js`, in order: (1) lint: **SKIPPED** (no linter is installed), reported as SKIPPED and explicitly not a pass; (2) load/ReferenceError smoke: the file is loaded in a fresh `vm` context holding only Auth0's globals and each handler is called once, so a load-time or first-call `ReferenceError` fails the gate (a limited substitute for lint, not a lint; it also rejects ESM syntax and a repo-relative `require`); (3) `node:test` over `test/*.test.js` and `test/golden/*.test.js`, with the count taken from node's own `# tests` totals and a guard that fails on zero tests, a missing glob, or a test-less file (`node --test` exits 0 on an empty glob); (4) the mutation script (below), where any survivor fails.
- The Action test run is part of the project test entry point so it cannot be skipped.

**Test families and what covers them.**

| Family | Covered by |
|---|---|
| Decision table (trigger rows 1-9 and additional trigger cases), config and secrets, Action-created inquiry and redirect, claims placement, removal APIs | `test/behaviour.test.js` (`execute:`, `continue:` tables and the named tests); golden invariants I1 (no create and no redirect on refresh or when `canRedirect()` is false), I2 (no create or redirect for an unrecognised audience), I3 (unmet gated scopes withheld), I4 (no `addScope`), I5 (no literal or un-namespaced claim), I6 (`osa/claims` shape), I8 (redirect target and params, inquiry ID in transaction metadata before redirect), I13 (deny on unknown audience) |
| Inquiry validation matrix, key-name style, forged URL params, fail-closed API errors, closure/precedence, `last_attempts`, `osa/last_attempt` | `test/behaviour.test.js`; golden matrix (synthetic inquiries in `test/golden/inquiries.cjs`); invariants I9 (fetch counts: one POST in `onExecutePostLogin`, one GET in `onContinuePostLogin`, URLs and headers) and I12 |
| Allowlist, NO-AGE-READ, no raw-response persistence/logging, no secret in output | golden harness (records api calls, logs, fetches, thrown; instrumented reads); invariants I7 (log lines), I10 (stored record keys, no sentinel), I14 (ID token untouched), I15 (no leak), I16 (no forbidden field read) |
| Whole-object write, no duplicate, stale `event.user`, removal fallback | `test/behaviour.test.js`; invariant I11 (one `setAppMetadata`, key `osa`) |

The mutation gate runs only `golden.test.js` against a patched copy; `behaviour.test.js` is not part of it. Each mutation is therefore killed by golden cases and invariants, not by the behaviour tests.

**Golden characterisation suite (`test/golden/`).** Its role is to pin the whole input-to-effect behaviour of the single file so any change is visible. `cases.js` is data only; `harness.js` runs one case through a handler and records api calls, logs, `fetch` calls and what was thrown, with `Date` frozen; `invariants.js` is an independent oracle (it does not import the Action) checking invariants I1-I16 on every case; `golden.test.js` compares each case's transcript with `transcripts.json` (a test checks that case ids equal fixture ids exactly and the matrix stays above a floor). The harness provides: a `fetch` stub that handles both POST (create inquiry) and GET (retrieve inquiry) with per-case responses, failures, delays and malformed bodies; `api.redirect.canRedirect` returning a per-case boolean; an `api.transaction.setMetadata` spy that records calls and their order relative to `sendUserTo`; and `event.transaction.metadata` as a per-case input to `onContinuePostLogin`.
- *Normalisation (what is not behaviour):* only key order, order within a run of consecutive removal calls, and redirect URL shape (origin plus path, query parameters as an object). Nothing else is normalised.
- *Fixture rule:* `transcripts.json` is recorded by `record.mjs` from the implementation, once, after the Action implementation has settled and the new tests pass; the recording is reviewed as a whole (create call, redirect params, metadata, failure outcomes, log lines). After that it is never regenerated to make a failing comparison pass; a deliberate behaviour change is made by editing the fixture entries it affects, by hand, in the same change, with the reason stated. The harness additions above and new cases (create success per audience, each create failure mode, `canRedirect` false, refresh protocol, metadata missing or invalid at `/continue`, query `inquiry-id` present, `reference_id_mismatch`) land before the recording.
- *Mutation gate (`mutate.js`):* 19 mutations M1-M19 (each breaks one design rule in a temporary copy of the file: defaulted `VAULT_MIN_LEVEL`, partial scope removal, redirect on removal failure (M3, its injected redirect uses the Persona `auth0-verify` integration target with `inquiry-id` and `auth0-domain` params), dropped `reference-id` or template check, raw-body log, birthdate read, government ID granting a level, dropped foreign-scope removal, chain model, unconditional write, redirect on refresh, redirect with a missing secret, mint from stale `event.user`, undefined name on first call) plus four for the create-and-resume design: M16 drops `api.transaction.setMetadata`; M17 reads the inquiry ID from the `/continue` query string instead of `event.transaction.metadata`; M18 removes the create-failure catch (a create error propagates or still redirects); M19 removes the `api.redirect.canRedirect()` guard. The suite must kill every one by golden cases and invariants; any survivor fails `npm test`.
- *Weight:* the fixture is about 1MB with roughly 147 distinct outcomes among its 1109 cases. A prune of redundant cases is a possible later task, not a requirement.

**Mint-only vs gated classification, as a decision-table matrix (behaviour through the handlers).** Inputs: `event.transaction.requested_scopes`, `event.transaction.protocol`, `event.resource_server.identifier`, held closure. Each row is one test; expected is `redirect | mint-only`, plus grant/withhold of the gated scope.

| # | Requested scopes | Protocol | Held closure vs required | Expected |
|---|---|---|---|---|
| 1 | status scope only (no gated) | interactive (`oidc-basic-profile`) | any | mint only, no redirect |
| 2 | status scope only | `oauth2-refresh-token` | any | mint only |
| 3 | gated | interactive | satisfies required | mint, grant gated scope, no redirect |
| 4 | gated | `oauth2-refresh-token` | satisfies required | mint, grant gated scope |
| 5 | gated | interactive, `canRedirect()` true | does not satisfy | create inquiry (POST, required level's threshold template), then **redirect** to the Persona integration target |
| 5a | gated | interactive, `canRedirect()` false (`prompt=none`) | does not satisfy | withhold gated scope, mint, **no create, no redirect** |
| 6 | gated | `oauth2-refresh-token` | does not satisfy | withhold gated scope, mint (with `last_attempt` if recorded), **never redirect** |
| 7 | none of the audience's scopes (plain login, audience-less) | interactive | any | mint only, no redirect, no Persona call |
| 8 | gated, `/continue` returns, earned level lower than required | n/a | partial | mint what was earned, withhold gated scope, no re-redirect |
| 9 | gated, `/continue` non-success | n/a | any | write `last_attempts` per Seam 3 item 3, withhold gated scope |

Additional trigger cases:
- Audience is read from `event.resource_server.identifier` (Community maps to `16plus` and its scopes; Vault to `18plus`). Unknown/missing identifier, or `requested_scopes` mixing the other audience's scopes: fails closed (no redirect, gated scope withheld), deterministic, never resolving to the lower threshold by accident.
- Satisfaction is by closure: holder of `18plus_estimated` requesting the Community gated scope is not redirected (row 3); holder of `16plus_verified` requesting the Vault gated scope **is** redirected (row 5, incomparable/insufficient); holder of `18plus_estimated` requesting Vault is not redirected (decided `VAULT_MIN_LEVEL = 18plus_estimated`; `18plus_verified` holders also satisfy it by closure).
- The required level is derived from audience plus config (and `VAULT_MIN_LEVEL` for Vault where the Action needs it), tested with `VAULT_MIN_LEVEL = 18plus_estimated` (the decided value) as the configured case, plus one parametrised config-flexibility test showing the parameter can be set to `18plus_verified` (then an `18plus_estimated` holder is redirected); that test is not a required-behaviour gate item. The Community requirement is `16plus_estimated` regardless.
- Trigger never reads `acr_values`: a request carrying `acr_values` (any value) with no gated scope yields mint only; with a gated scope the outcome is identical to the same request without `acr_values`.
- No dependence on `event.refresh_token` (fake `event` without it passes every row).
- `requested_scopes` is read (request), not `target_scopes` (live): a fixture where they differ asserts the request drives the trigger.

**Threshold configuration.** `THRESHOLDS` entries carry audience, `gatedScopes[]`, `statusScope`, `personaTemplateIdSecretName` (`PERSONA_TEMPLATE_ID_16PLUS` / `_18PLUS`). Config-only extension test: inject a third synthetic threshold entry and run derivation, redirect-URL building, validation and mint against it with no code change.

**Persona redirect and validation.**
- **Inquiry creation and redirect (handler behaviour, criterion A).** `onExecutePostLogin` guards with `api.redirect.canRedirect()`, creates the inquiry with a POST to the Persona inquiries endpoint, stores its ID, then redirects. Tests (write first, each with a granted and a denied twin):
  - *Create called once per audience:* for a Community request, exactly one POST, body carries the 16+ template ID (from `PERSONA_TEMPLATE_ID_16PLUS` via `event.secrets`) and `reference-id` equal to `event.user.user_id`; for a Vault request, exactly one POST with the 18+ template ID and the same `reference-id` rule. Bearer header uses `PERSONA_API_KEY`; a request timeout is set (assert the abort signal or timeout option is passed). No other user data (email, name, DOB) in the body.
  - *Redirect target and params:* `api.redirect.sendUserTo` is called once with `https://withpersona.com/integrations/auth0-verify` and a query object holding exactly `inquiry-id` (the id returned by the create call) and `auth0-domain`; no `reference-id`, template or other parameters in the URL.
  - *`auth0-domain` equals `event.request.hostname`:* parametrise the fixture hostname (a custom domain and a tenant domain) and assert the param follows the hostname, never a hard-coded or secret-derived value.
  - *Metadata before redirect:* `api.transaction.setMetadata('persona_inquiry_id', <id>)` is called exactly once with the created inquiry ID, strictly before `sendUserTo` (call-order assertion); it is never called when no inquiry was created.
  - *Each create failure fails closed:* HTTP 5xx, 4xx, network error (fetch rejects), timeout (abort), malformed or empty response body, response missing `data.id`, an `id` not matching the expected inquiry-id format (e.g. not `inq_` prefixed alphanumerics; includes a very long, whitespace, or URL-metacharacter id), and each missing secret (`PERSONA_API_KEY`, the audience's template ID secret). Every case asserts: no `sendUserTo`, no `setMetadata`, gated scope withheld (removal APIs called), minted claims all false, login still completes, no throw out of the handler, and exactly one generic log line `age-verification outcome=persona_create_failed` with no response body, status text, key or id.
  - *No create or redirect when redirect is not possible:* `canRedirect()` false (the `prompt=none` case) and `protocol === 'oauth2-refresh-token'` each yield zero fetch calls, zero `sendUserTo`, zero `setMetadata`, gated scope withheld.
  - *Unrecognised or mixed audience, missing/empty `user_id`:* no create, no redirect, fail closed.
  - *Mint-only rows (1, 2, 3, 4, 7):* zero fetch calls.
- **Resume input (through `onContinuePostLogin`).** The inquiry ID is read only from `event.transaction.metadata.persona_inquiry_id`.
  - Metadata present and valid: exactly one GET to `.../inquiries/<id>` with that id.
  - Metadata missing, empty, not a string, or failing the inquiry-id format check: refuse. No fetch, no `setAppMetadata`, gated scope withheld, minted claims all false, generic log outcome.
  - Query ignored: with valid metadata, a `/continue` request carrying a different `inquiry-id` (and `status`, `reference-id`, `template` params) fetches the metadata id only; with metadata missing and a valid-looking query `inquiry-id` present, still refuse and make no fetch (kills M17).
  - Evaluation requires status `completed`, template equal to the audience's configured template, and inquiry `reference-id` equal to `event.user.user_id`. A `reference_id_mismatch` (another user's completed, otherwise-valid inquiry, including one planted in metadata) writes nothing to `app_metadata`, mints no level, withholds the gated scope, and logs only the generic `inconclusive` outcome (no distinct mismatch token; the fixed log pattern stays narrow).
- **Inquiry validation matrix (through `onContinuePostLogin` with a stubbed Persona response)** (criteria A, D; rules in the design note, [Decision 3, Level computation](slice2a-design-note.md#3-persona-configuration-per-age-threshold-config-only-extension)). Every case returns "not verified" unless stated, with a granted-path twin so both polarities exist. Fixtures are synthetic and built from the OBSERVED structure (field paths only: `data.attributes.status`, `data.attributes['reference-id']`, `data.relationships['inquiry-template'].data.id`, `data.relationships.verifications.data[]` joined to `included[]` by id, `included[].attributes.status`, `included[].attributes.checks[]`, `data.attributes.fields.<name>.value`); no real values, ids or PII.
  - *Inquiry status:* only `completed` can pass; `pending`, `failed`, `expired`, `created`, `needs_review`, `declined`, missing/unknown do not (each with an otherwise-passing verification).
  - *Reference id:* equals `user_id` passes; different (including another user's valid completed inquiry) rejected; absent rejected.
  - *Template:* equals the configured template for the attempted threshold passes; a different template rejected; cross-threshold replay both directions (a completed 16+ inquiry presented for 18+ and the reverse) yields no level.
  - *Per-verification evaluation matrix.* Each verification in `verifications.data[]` is evaluated on its own; a level is yielded only when at least one carries an affirmative yes/no age answer in its documented, observed place. If several qualify, the `*_verified` one wins and its method is recorded. A verification without an affirmative result contributes nothing and does not veto another's. No qualifying verification = inconclusive (neutral page (iii)), never a guessed level.

    | Fixture (verification set and state) | Expected |
    |---|---|
    | only `{selfie}`, selfie `passed`, `selfie_age_threshold_comparison` `passed` | pass: `selfie`, `<threshold>_estimated` (16+ observed; 18+ assumed from the clone, provisional) |
    | only `{selfie}`, selfie `passed`, age check `failed` | NOT a pass, even with inquiry `completed` (NOT_REQUIRED-failure case) |
    | only `{selfie}`, selfie `passed`, age check missing from `checks[]` | NOT a pass |
    | only `{selfie}`, selfie `failed` (age check `passed`) | NOT a pass |
    | only `{selfie}`, selfie `passed`, age check `passed`, another `not_required` check (e.g. `selfie_glasses_detection`) `failed` | still a pass (only the named age check is read; "all checks passed" must not be relied on) |
    | only `{digital-id-connect-id}`, `passed`, `fields.connect_id_over_16.value === true` (16+ template) | pass: `connectid`, `16plus_verified` |
    | same, `connect_id_over_16.value === false` | NOT a pass (candidate `not_of_age`, provisional, see below) |
    | same, field `null`, missing, or non-boolean truthy (`"true"`, `1`) | NOT a pass |
    | same, field `true` but ConnectID verification not `passed` | NOT a pass |
    | only `{digital-id-connect-id}`, `passed`, `fields.connect_id_over_18.value === true` (18+ template) | pass: `connectid`, `18plus_verified`. PROVISIONAL: field unobserved |
    | 18+ template, ConnectID `passed`, only `connect_id_over_16` true | NOT a pass (each threshold reads its own field) |
    | selfie and ConnectID both qualifying (16+) | pass: `16plus_verified`, method `connectid` (verified wins over estimated); the selfie result does not appear in the record |
    | selfie qualifying, ConnectID `passed` but field false/missing | pass: `<threshold>_estimated`, method `selfie` (non-qualifying verification does not veto) |
    | only `{government-id}`, verification `passed`, inquiry `completed`, no yes/no age answer in any observed place | inconclusive: no level, no `setAppMetadata` level write, no verified mint, gated scope withheld, neutral page (iii). Regression: government ID cannot yield a level yet (both thresholds) |
    | `{government-id, selfie}`, government ID `passed`, only the selfie age check qualifies | pass: `<threshold>_estimated`, method `selfie` (government ID contributes nothing). Documented explicitly; design question for `solution-architect`: is awarding `estimated` from the selfie while a passed government-ID document was also presented the intended outcome, given the user may expect the document to count? Flagged, not assumed wrong |
    | `{government-id, selfie}`, selfie age check not qualifying | inconclusive (government ID contributes nothing) |
    | `{government-id}` verification `passed` AND `id_age_comparison` check `passed`, inquiry `completed` (CURRENT RULE regression) | still NO level: inconclusive, neutral page (iii), no write. Government ID yields nothing for now even with both statuses passed; this test must stay green until the future rule is enabled |
| **PROVISIONAL (BLOCKED, not a passing criterion)** `{government-id}` verification `passed` AND `id_age_comparison` `passed` | future rule: `<threshold>_verified`, method `government_id`, `osa/amr []`, `osa/ivm ['phy']`. Enabled only after the Persona dashboard age threshold is configured AND an under-age run is observed failing the check (OQ8). Written as a skipped/pending test labelled PROVISIONAL; never counts toward test-completeness |
| observed 3-verification government-ID inquiry: government-id entries (failed, failed, passed); the failed ones also have `id_age_comparison` `passed` | failed entries never qualify (an `id_age_comparison` `passed` on a failed verification is ignored) and never block the passed entry; under the current rule the whole set is still inconclusive; under the PROVISIONAL future rule the passed entry qualifies alone |
| government-id entries all `failed` (each with `id_age_comparison` `passed`) | inconclusive, no level |
    | unknown verification type alone, empty set, duplicates of a non-qualifying type | inconclusive (unknown types contribute nothing) |
    | unknown verification type alongside a qualifying selfie or ConnectID | pass per the qualifying verification (unknown contributes nothing, does not veto) |

  - *URL parameters never evidence:* forged `inquiry-id`, `status`, `reference-id`, `template`, and `fields[connect-id-over-16][value]` query params have no effect; nothing is read from the `/continue` query string.
  - Persona API error, timeout, non-2xx, malformed/empty body, `included[]` missing a referenced verification id: fail closed, no write.
  - Threshold not re-derivable at `/continue`: deny.
- **Level computation** is from the inquiry response only (API fields, never URL params). The method follows the qualifying verification (`selfie` gives `*_estimated`; `connectid` gives `*_verified`; `*_verified` wins when both qualify); government ID produces no level until its age result is observed. The 18+ rows and the government-ID mapping are PROVISIONAL (section 4).
- **NO-AGE-READ (design principle: no component reads, derives, computes, stores or logs actual age, DOB or age band, even transiently; the only age input is Persona's yes/no).** Build a synthetic government-ID fixture whose `birthdate` field and `fields.selfie_age_estimated` (and any estimated-age/band attribute on the selfie verification) carry distinctive sentinel values, wrapped so every property access is observable (getter or `Proxy` `get` trap recording accessed paths). Run `onContinuePostLogin` for pass, fail and government-ID variants and assert: (a) the recorded access paths never include the birthdate, `selfie_age_estimated` or any estimated-age/band path (only the named yes/no signals are read: `selfie_age_threshold_comparison` status, `connect_id_over_16`/`_18` value, `id_age_comparison` status once enabled); (b) the sentinels never appear in the stored record, `last_attempts`, any `console` output or any token claim (serialise all). Applies to both polarities (granted and denied runs).
- **Key-name style tests.** Top-level attributes and relationships are kebab-case (`reference-id`, `inquiry-template`); inquiry fields and check names are snake_case (`connect_id_over_16`, `selfie_age_threshold_comparison`). Assert the accessors read exactly those keys: a fixture using snake_case `reference_id` / `inquiry_template` (wrong style) is rejected (no pass), and one using kebab-case `connect-id-over-16` or `selfie-age-threshold-comparison` for a field/check is not recognised (no pass).
- **Secrets and log pattern.** Across every create and resume case (success and each failure), serialise all `console` output, `setAppMetadata` and `setMetadata` arguments, redirect URL and claims: `PERSONA_API_KEY` (use a distinctive sentinel value) appears in none. Every log line matches the allowed pattern `age-verification outcome=<token>` optionally with the inquiry id; the allowed outcomes include `persona_create_failed` (the new create-failure outcome) alongside the existing ones, and a test fails on any line outside the pattern or any unlisted outcome token. The allowlist also includes TEMPORARY live-test debug lines in the Action, as an explicitly labelled debug allowlist in invariant I7 (anchored patterns, so an API key, user id, field value, DOB or age still fails): five create/redirect lines (`persona_create_start` x2, `persona_create_inquiry_success`, `persona_redirecting` x2, which print the template id, inquiry id and redirect URL) and the `age-verification DEBUG inquiry=<id> ...` reason-code lines from `onContinuePostLogin` (inquiry completed and template-match booleans; per verification its type, status, yes/no/none answer, and either the age-check name's presence and status token or the ConnectID field name's presence and `typeof`; then threshold, ok and the evaluation reason code; never a field value). They and the behaviour-test log filter are removed, with the lines in the Action, before production. Privacy invariant (no DOB or age read, stored or logged) holds on the create path too: the create response and request are checked for sentinels as in NO-AGE-READ below.
- **Allowlist extraction and no raw-response persistence/logging (criterion D).** Build a synthetic full-shape fixture carrying every sensitive category from the design note's data-minimisation paragraph (photo/video/document URLs, face coordinates, similarity scores, estimated age or band, device-behaviour signals, and populated birthdate/email/name/address fields, each with a unique sentinel string). Run `onContinuePostLogin` for pass and fail variants and assert: (a) the only values derived from the response that leave the handler are the allowlist (level, method, `template_id`, `inquiry_id`, `verification_types`, outcome); (b) the serialised `setAppMetadata` argument contains no sentinel and no key outside the stored record shape; (c) a `console` spy (all methods) captured nothing beyond inquiry id and outcome and no sentinel; (d) no `api.accessToken.setCustomClaim` / `api.idToken` value contains a sentinel (serialise all claims). Adding a new unexpected key to the fixture never reaches the record (allowlist, not denylist).

**Handler behaviour (fake `event`/`api`).**
- Rows 1-9 above exercised end to end through `onExecutePostLogin` / `onContinuePostLogin`, asserting `api.redirect.sendUserTo` calls (zero or one), Persona fetch calls (zero unless `/continue`), and `api.transaction.removeTargetScope` for withheld scopes (also `api.accessToken.removeScope` as the fallback; `addScope` is never called, asserted as a spy never invoked).
- Mint-only branch is evaluated ahead of the gated branch: a fixture satisfying both never redirects.
- Claims set via `api.accessToken.setCustomClaim` only; `api.idToken.setCustomClaim` never called for `osa/*`; literal `acr`/`amr` never set (only namespaced keys).
- Nothing but the Action writes `app_metadata.osa`; static check in section 8 item 10.

### Seam 3 — Action `last_attempts`, `app_metadata` write, and `osa/last_attempt` claim (through the handlers)

1. **Write decision (existing records plus the new record, observed as the `setAppMetadata` call):** append-only; level already present gives no duplicate and no write; adding `18plus_verified` to a user holding `16plus_*` appends and keeps the old record; array never mutated or reordered; record fields exactly `{level, provider, method, template_id, inquiry_id, verification_types, verified_at}`; no `reference_id`.
2. **Whole-object write:** the Action builds the next `osa` object from a local variable and calls `setAppMetadata` once with the whole `osa` object (assert call shape; nested-merge behaviour itself is tenant-only, section 4). Reads within the same invocation use the local variable, not `event.user` (fixture where `event.user` is stale after a write).
3. **`last_attempts` write rules.** Keyed per threshold, one entry each, overwritten on each attempt; shape exactly `{outcome, inquiry_id, template_id, attempted_at}`.
   - `not_of_age` only when the inquiry is `completed`, the relevant verification `passed`, AND Persona's yes/no age answer is affirmatively negative (`connect_id_over_16`/`connect_id_over_18 === false`, or the selfie age check present with a non-passed status); no age is computed or held. **PROVISIONAL:** these rules are unobserved (no failing run seen); the `not_of_age` vs `inconclusive` tests are written against the design note's rules, labelled provisional, and are not evidence of Persona's real failing behaviour (section 4).
   - Boundary cases for `inconclusive` (never `not_of_age`): inquiry `completed` but the verification did not pass; age field `null`/missing; selfie age check missing; no verification with an affirmative yes/no age answer (including government ID alone); Persona API error.
   - Every other non-success (failed, declined, expired, pending, abandoned, needs_review, API error, unknown) writes `inconclusive` or nothing, never `not_of_age`.
   - A later success appends the verification and **clears** `last_attempts[t]` for every threshold satisfied by the new level's closure: an `18plus_*` success clears both `18plus` and `16plus` entries; a `16plus_*` success clears only `16plus` and leaves a recorded `18plus` entry intact.
   - The mint ignores any `last_attempts` entry whose threshold is already satisfied by the held closure (stale entry present alongside a held level yields no `osa/last_attempt`).
4. **No PII / age / raw response.** Serialise the full `setAppMetadata` argument for a run with a PII-laden fake Persona response (name, birthdate, address, estimated age/band, selfie/document URLs, raw body) and assert none of those values or keys appear anywhere in it, including in `last_attempts`. Spy on `console`: nothing logged beyond inquiry ID and outcome.
5. **`osa/last_attempt` claim.** Equals `{threshold, outcome}` only (no `attempted_at`, `inquiry_id`, template, age). Emitted only for the audience's threshold, and only when the held closure does not satisfy the level that audience requires. Absent when: the level is satisfied; the recorded attempt is for the other threshold; no attempt recorded. Under `VAULT_MIN_LEVEL = 18plus_estimated`, an `18plus_estimated` or `18plus_verified` holder gets no `osa/last_attempt` even if a stale 18+ entry exists.

---

## 2. Website guard (`storefront`)

### Seam 4 — Guard resolver (pure)

Inputs: decoded token payload (or token acquisition failure), required audience, required gated scope(s), required level name. Tests:

- **Missing OR false = unverified, identical result:** missing `osa/claims`, missing required entry, `false`, `null`, non-boolean truthy (`"true"`, `1`), non-object `osa/claims`, null/undefined payload, malformed/opaque/non-JWT token, thrown `getAccessToken`: all unverified, no error surfaced.
- **Three factors checked, each failing alone yields unverified:** `aud` equals the required audience; `scope` contains the required gated scope; `osa/claims[level]` is `true`. Scope alone never proves verification (token with gated scope but claim false is unverified; claim true but gated scope withheld is unverified).
- **Cross-audience:** a Vault-audience token with `18plus_*` true does not satisfy Community; a Community token does not satisfy Vault; same payload under the wrong `aud` is unverified.
- **No consumer-side hierarchy or provenance:** guard reads only `osa/claims[level]`. Required entry false while a higher one is true: unverified. Payloads whose `osa/acr`/`osa/amr`/`osa/ivm` indicate a higher level but whose `osa/claims[level]` is false: unverified. Literal `acr`/`amr` and `osa/last_attempt` never satisfy the guard (regression kept). Method claims (`amr`, `ivm`) never alter the result: identical payloads differing only in method give identical results.
- **Community level:** requires `osa/claims['16plus_estimated'] === true`; the four closure fixtures (payloads minted by the Seam 1 function) all verify Community, including an `18plus_estimated`-only payload.
- **Vault level via `VAULT_MIN_LEVEL` (config parameter), decided value `18plus_estimated`:** `18plus_estimated` true verifies; an `18plus_verified` payload (all four) verifies by closure; a `16plus_verified`-only payload does not; a `16plus_estimated`-only payload does not.
  - Config-flexibility only (one parametrised test, not a required-behaviour item): with the parameter set to `18plus_verified`, an `18plus_estimated` holder does not verify and an `18plus_verified` holder does.
  - **Config validation (design note Decision 1, Consumer check):** if `VAULT_MIN_LEVEL` is missing or not one of the four level names, the guard denies `/vault` for everyone (including `18plus_verified` holders), starts no Persona redirect, and logs a config error containing no user data. Tests:
    - missing value: deny; no redirect to Persona; config error logged; log line contains no user data (no user id, email, claims, token or inquiry values).
    - unrecognised value (e.g. empty string, wrong case, `21plus_verified`): same four assertions.
    - each valid value (`16plus_estimated`, `16plus_verified`, `18plus_estimated`, `18plus_verified`): config accepted, no config error logged, and the guard evaluates the holder normally (a sufficient holder verifies; an insufficient holder follows the normal redirect path).
- **Lazy acquisition for both audiences:** the guard calls `getAccessToken({ audience, scope })` with the audience's gated scopes **plus** its status scope, for Community and for Vault (assert the arguments for each; mocked client). A token is obtainable even when the gated scope is withheld (status scope present, gated absent, claims false) and the result is unverified, not an error.

### Seam 5 — Page selection (pure) and page states

Selection from the guard result plus `osa/last_attempt` (a routing hint only). Table, one test each, both thresholds:

| Guard result | `osa/last_attempt` (for the requested threshold) | `VAULT_MIN_LEVEL` / held | Page |
|---|---|---|---|
| level held | any | any | verified content (no interstitial) |
| not held | absent | any | (i) informational |
| not held | `not_of_age` | any | (ii) not-confirmed |
| not held | `inconclusive` | any | (iii) neutral failure message with (i)'s interstitial |
| not held | other threshold's attempt only | any | (i) |
| Vault, user holds `18plus_estimated` | n/a | `VAULT_MIN_LEVEL = 18plus_estimated` | verified |
| token unobtainable / claims missing | absent | any | (i) |

`not_of_age` only ever selects (ii); `inconclusive` and every other value never selects (ii). Until Open Question 6's dependency is met, page (ii) is not built and (iii) is used for all non-success outcomes; the (ii) rows are blocked (section 4).

**Content criteria (static assertions on rendered markup; harness per existing convention, `storefront-engineer` to confirm):**

- **Page (i) (criterion B):** names the legal reason (OSA Part 4A for `/community`; Part 9 Class 2 and 18+ for `/vault`); names Persona as a third-party collector of biometric/document data; states what is collected per method; states Persona destroys it and the site keeps only the verified flag, the **method used**, inquiry ID and date; discloses that the method is retained as a record of the user's choice and not used to decide access; offers a decline path keeping Tier 0 browsing. The three methods are equal choices (same element type, no default/pre-selected, no pre-ticked box; selfie always present, review check that it is never removed while another method is offered). Page (i) lists all three methods (selfie, ConnectID, government ID) as equal choices, matching exactly the methods the live template offers; consent wording is specific per method (what is collected, by whom); the government-ID option is accompanied by a notice, in the same element/group and adjacent to the option (assert presence and DOM proximity, not just somewhere on the page), stating that government ID is not yet accepted in this demo, the check may not complete, and the user can use selfie or ConnectID instead; the notice makes no promise the method will succeed; selfie and ConnectID remain offered at equal weight with no pre-ticked default and per-method consent; click required, no auto-redirect (criteria B, F, G); the copy does not promise that every offered method will be accepted (criterion G; a test asserts no "all methods accepted" style promise and that each of the three methods has its own collection statement). "Agree and proceed" and "go back" have equal weight (same element type and styling class, neither default-highlighted/auto-focused). Consent wording is tier-specific (Community names 16+/Part 4A; Vault names 18+/Class 2).
- **No auto-redirect (all of i, ii, iii):** rendering performs no navigation, no `redirect()`, no meta refresh, no script navigation; the only route to Auth0/Persona is a user-activated anchor/form. Click target is `/auth/login?returnTo=<route>&audience=<audience>&scope=openid profile offline_access <gated scopes>`; `prompt` and `acr_values` absent.
- **Page (ii) `/age-check-not-confirmed`:** wording exactly "Our last check could not confirm you meet the age requirement for this section." (or the design note's current wording); does not state or imply the user's age; does not contain "too young", "underage", "under age", or any age number/band; non-punitive; offers "check again" and "cancel / back to storefront"; "check again" links to page (i), not directly to `/auth/login` or Persona (full disclosures and a fresh click precede any redirect). The outcome never appears in URLs, query strings or logs (assert the rendered links and any log spy contain no outcome value). Rendered only for an authenticated session.
- **Page (iii):** neutral "we couldn't complete the check, you can try again" with (i)'s interstitial; never the (ii) wording.
- The page set is (i)-(iii); there is no page (iv) and no stronger-method page is tested.
- **Gating scope (criterion C):** plain `/auth/login` links on home/catalog/cart/checkout carry no `audience`, `scope`, or step-up parameters; storefront `authorizationParameters` is audience-less `openid profile email offline_access` with no gated or status scope; plain login is never gated; `/vault` placeholder renders no claim-dependent content; base purchase requires authentication only.
- **Unauthenticated:** no gated content; behaviour per design for no session; assert any login redirect URL exactly (audience, scope, `returnTo`; no `acr_values`, no `prompt`).

### Seam 6 — Storefront `proxy.ts` token refresh and persistence (gated paths only)

Rationale and behaviour: [`slice2a-design-note.md`](slice2a-design-note.md) Decision 2, end-to-end step 1. The proxy exists only so the refreshed per-audience token set is persisted to the session cookie (a Server Component cannot write it); it never decides access. Tests are written first, with a mocked auth client and fake `request`/`response`. Each has a denied-side twin where noted.

- **`gatedRefreshFor(pathname)` (pure):**
  - strict path match: `/community` and its subpaths (`/community/x`, `/community/x/y`) return the Community audience and scope options; `/vault` and subpaths return the Vault options only when the 18+ config (`VAULT_MIN_LEVEL`) is valid;
  - negatives return nothing: `/communityfoo`, `/community-x`, `/vaultfoo`, `/`, `/catalog`, `/cart`, `/checkout`, `/auth/login`, empty string, non-string input;
  - `/vault` with missing or invalid 18+ config returns nothing (consistent with the guard denying `/vault`);
  - never throws, for any input including `undefined`, `null` and malformed paths.
- **Proxy calls `getAccessToken(request, res, { audience, scope })`:**
  - exactly once for a `/community` request with a session; not called for any non-gated path; not called when anonymous (no `__session` cookie); not called for a prefetch request (assert on the exact prefetch signal the implementation uses, which `storefront-engineer` must name);
  - the call receives the same `res` that `auth0.middleware` returned.
- **Failure is swallowed:** a thrown or rejected `getAccessToken` does not propagate; the proxy returns the same response object `auth0.middleware` produced, with status, headers and cookies intact.
- **Options parity:** the audience and scope options the proxy passes are deep-equal to the options the page guard passes for the same route (Seam 4 lazy-acquisition arguments, status scope plus gated scopes), for Community and for Vault. One shared source, asserted by test.
- **Proxy decides nothing:** it never reads or inspects claims or the returned token; never redirects; never sets allow/deny style headers; never alters the status of the middleware response. Log spy: no token, claim or `osa/*` value in any `console` output.
- **`designBoundary.test.ts` still passes** (no Persona key, return route or Management API client in `storefront/`; no `acr_values` trigger).

---

## 3. Failure paths (Action; blocking for Done)

Each case asserts: no `setAppMetadata` change to `verifications[]`; mint yields the required `osa/claims` entry false; gated scope withheld; guard test with the resulting token shape is unverified; user can start again (no lockout); and `last_attempts` is written/not written per Seam 3 item 3.

- Inquiry `failed`, `declined`, `expired`, `pending`, `created`, `needs_review`, abandoned return.
- `/continue` with missing or invalid `persona_inquiry_id` in `event.transaction.metadata` (a query `inquiry-id` does not substitute), or a metadata inquiry id that 404s.
- Persona create-inquiry failure in `onExecutePostLogin` (5xx, network, timeout, malformed response, bad id format, missing secrets): no redirect, see Seam 2 "Inquiry creation and redirect".
- Persona retrieve API 5xx/timeout/network error.
- Valid completed inquiry for another user, or for the other threshold's template.
- Completed inquiry that does not establish the required level (earned level lower than required: mint what was earned, withhold gated scope, no re-redirect; decision table row 8).
- Completed inquiry with no affirmative yes/no age answer readable (including government ID alone): not success, no `not_of_age` written.
- Every NOT_REQUIRED-failure, ConnectID-field (false/null), government-ID-only and inconclusive row of the inquiry validation matrix (Seam 2): no verification write, gated scope withheld.

---

## 4. Blocked-on register (not passing criteria)

Do not write assertions that encode a guess. Each row ties to a design-note Open Question and a gate item (section 8). Tests written against the current proposal are labelled provisional and change with the decision; none counts as evidence for the blocked fact.

| Test | Blocked on (design note) | Gate item |
|---|---|---|
| 16+ selfie (`*_estimated`) and 16+ ConnectID (`*_verified`) classification: observed (read-only inspection via `scripts/persona-inspect/`); these validation rows are tested as observed-structure fixtures, not blocked | OQ4 (partially settled) | n/a |
| **18+ paths PROVISIONAL:** 18+ selfie age-check configuration and `fields.connect_id_over_18` are unobserved until an 18+ selfie inquiry and an 18+ ConnectID inquiry are inspected. 18+ rows of the `validateInquiry` matrix, `18plus_*` redirect-and-return fixtures and the 18+ manual steps are labelled provisional and change with the observation | OQ4; post-build verification tasks | 8 |
| Method claim mapping `selfie` => `amr ['facliv']`, `connectid` => `amr [] + ivm ['connectid']` is tested as the design is written (`facliv` is a disclosed loose fit; `connectid` is an unregistered agreed value; sources are IETF drafts). `government_id` => `amr [] + ivm ['phy']` is exercised only by the PROVISIONAL fixture | OQ4, OQ8 | 8 |
| Government-ID rule (`id_age_comparison` semantics, Persona dashboard threshold configuration, and an observed failing under-age run): until all three are observed, a government-ID completion yields no level and the PROVISIONAL future-rule test stays pending | OQ8 | 8 |
| Government ID: offered, but its age-result location is unobserved. Tested now: completed government-ID inquiry yields no level (inconclusive, neutral page (iii)); government-ID plus selfie yields `estimated`/`selfie` only when the selfie qualifies. The PROVISIONAL synthetic government-ID fixture (mapping `*_verified`, `government_id`, amr `[]`, ivm `['phy']`) is BLOCKED on observation and is rewritten against the observed location | OQ8 | 8 |
| `not_of_age` vs `inconclusive` outcome tests (Seam 3 item 3, failure paths): PROVISIONAL, blocked on observing a failing/under-age run (selfie age check non-passed; `connect_id_over_16`/`_18` false). Until observed, they assert the design note's rules only | OQ6, OQ7 (status semantics evidenced: `completed` does not prove the age check passed; no failing run observed) | 8 |
| Page (ii) built vs not, and the page (ii) selection/content/manual tests: blocked on the same observed failing run. Until then page (ii) is NOT built and (iii) is used for every non-success outcome | OQ6 | 8 |
| (none) `VAULT_MIN_LEVEL` | Decided: `18plus_estimated`; missing/unrecognised value resolved (deny `/vault` for everyone, no Persona redirect, config error logged with no user data). Not blocked; the `18plus_verified` setting is config-flexibility only | n/a |
| Page (iv), s 63DB loop and verified-only 18+ step | Out of scope while `VAULT_MIN_LEVEL = 18plus_estimated`; revisit only if the parameter is changed (s 63DB scope ruling is recorded as OQ2) | carried forward by name |
| s 108 adequacy of selfie-only for 18+ / Class 2; whether the 18+ template can pass on selfie alone | OQ1 (open); Slice 3 concern | carried forward by name |
| Wording or assertions that settle ConnectID's s 63DB classification (treated as inside the s 63DB(1) restricted category until accreditation is resolved, Decision 4) | OQ3 (ConnectID accreditation under the Digital ID Act 2024, open fact, unconfirmed). Page (i) tests assert ConnectID is an equal choice and selfie is always offered, not the classification | carried forward by name |
| Tenant tests: `removeTargetScope` vs `removeScope` observable effects; `requested_scopes` contents during refresh; refresh exchange has `protocol === 'oauth2-refresh-token'`; first-time silent refresh for a never-requested audience via MRRT; audience missing from `refresh_token.policies` fallback; stale cached token after verification and whether `refresh: true` fixes it; `setAppMetadata` nested-merge; `refresh_token.policies` via Deploy CLI. Fake-`api` tests can assert the Action calls the removal APIs and builds a whole-object write, never that they work; claims remain authoritative | OQ5, OQ9, and Decision 2 live-tenant items | 8 |
| `returnTo` round trip to the originating page (unit test asserts the parameter only) | OQ10 | 8 |

---

## 5. Manual / sandbox checklist (what automation cannot cover)

Persona's hosted UI needs camera/document capture, the project owner has ruled out browser automation, and ConnectID cannot be scripted; e2e automation is not planned. Seam 2 handler tests carry the automatable half of the redirect/resume cycle. Use a Persona sandbox for outcomes and a real tenant; seeding `app_metadata` via the Management API is acceptable test setup only. Report each as observed fact.

1. Unverified user, `/community`: page (i) shown, no redirect until click; click goes through `/auth/login`, SSO reused with no login form (no `prompt`), Persona redirect fires, complete inquiry, return, `returnTo` lands on `/community`, verified page shown.
2. Returning verified user (new session, plain audience-less login): `/community` proceeds with no consent page and no redirect; refresh exchange observed (`protocol` `oauth2-refresh-token`), gated scope granted, true claims.
3. Unverified user via refresh: gated scope withheld, claims all false, guard shows page (i); no redirect attempted.
4. First-time silent refresh for an audience the first login never requested (Community, then Vault) returns a token via MRRT; audience missing from `refresh_token.policies` behaviour recorded.
5. Failed, abandoned and declined inquiries: user stays as before, can retry, `last_attempts` content matches the rules (outcome only, no age/PII), page (iii) shown.
6. Not-of-age result (BLOCKED until a failing/under-age run is observed, OQ6/OQ7): record what Persona actually returns for a failing selfie age check and for `connect_id_over_16` false; only then page (ii) is built and shown with the non-punitive wording, "check again" shows page (i) then a fresh click, and success afterwards clears the attempt. Until then every non-success shows page (iii).
6a. Inspect the stored record and logs after pass and fail runs (16+ selfie, 16+ ConnectID): `app_metadata.osa` and Action logs contain only the allowlist (no URLs, coordinates, scores, estimated age, behaviours, birthdate/email); redirect URL carried `reference-id` equal to the user id; a completed government-ID-only inquiry yields no level and shows page (iii); government ID plus selfie yields `estimated` via selfie only when the selfie age check passed.
6b. 18+ (PROVISIONAL until an 18+ selfie inquiry and an 18+ ConnectID inquiry are inspected): record the 18+ selfie age-check configuration and whether `connect_id_over_18` exists and populates; update the provisional 18+ tests accordingly.
7. Token contents: `osa/*` on the audience access token only; absent from ID token, `/userinfo`, `session.user`; literal `acr`/`amr` not set; four ACR URNs and method claims as designed for each method actually available.
8. Already-satisfied higher-level user (real or seeded `18plus_*`): requesting 16+ mints provenance of the held level and never redirects (end-to-end ACR regression).
9. `18plus_verified` after `16plus_*`: 18+ success clears both `last_attempts`; verified-vs-estimated outcome per method as the template actually behaves.
10. Once Vault is exercised with `VAULT_MIN_LEVEL = 18plus_estimated`: `18plus_estimated` and `18plus_verified` holders pass; `16plus_*`-only holder is redirected to the 18+ template.
11. Plain login and Tier 0 browsing never reach Persona; stale cached token after verification and `refresh: true` behaviour; `removeTargetScope` vs `removeScope` effects; `setAppMetadata` nested-merge.
12. Persona template offers selfie, ConnectID and government ID as equal choices on both thresholds, selfie always present; page (i) copy matches the methods offered (criterion G). Review check: method is not read by any gate.
13. Proxy persistence (Seam 6): the first `/community` hit shows no `Failed to persist` warning in the server log and the page renders on that same request.
14. Exactly one `sertft` (refresh-token exchange) for the community-lounge audience on the first `/community` hit, none on reload, and no `fertft` (failed exchange) in the tenant log.
15. `__session` cookie chunk sizes are recorded after the per-audience token is persisted, and no request returns 431.

---

## 6. Existing tests: valid vs retarget (triage under the new closure rules)

| Existing test | Verdict |
|---|---|
| `session.test.ts`: no session gives `unauthenticated` | Stays valid. |
| `session.test.ts` / `osaClaims.test.ts`: opaque token, thrown `getAccessToken`, missing `osa/claims`, all-false claims, truthy-non-boolean, malformed `osa/claims`, literal `acr`/`amr` regression | Stay valid as fail-closed cases, re-pointed at the level-parameterised guard (Seam 4); rename to the unverified state if the type changes. |
| Payload with only `16plus_estimated: true` gives verified | Retarget: must also carry the correct `aud` and gated `scope`; token fixtures currently omit `aud`/`scope` and would wrongly pass once the guard checks them. Add three-factor and cross-audience cases. |
| `18plus_verified: true` **alone** (other booleans missing/false) satisfies the 16+ gate | Remove/retarget: consumers do not infer a higher level. Replace with: a payload minted by the Seam 1 function for any 18+ level (all required booleans true by closure) verifies Community; a hand-built payload with only the higher boolean true and `16plus_estimated` false is unverified. |
| Tests asserting `16plus_verified` satisfies `16plus_estimated` by the guard | Move to Seam 1 closure tests (mint-time); the guard test takes the minted payload. |
| Tests/fixtures asserting `18plus_estimated` is not a level, or a three-level model (`16plus_estimated < 16plus_verified < 18plus_verified` chain), or `resolveHeldLevel` returning a single "highest" level | Remove/retarget: four levels, two axes, no "highest held level"; `16plus_verified` vs `18plus_estimated` incomparable. |
| `osa/verification` as an object keyed by level, `method: "persona_facial"`, `["x-connectid"]` AMR, `osa/ivm=["phy"]` only for government ID | Retarget: `osa/verification` is the array of real records with the current record shape; AMR/ivm per the method mapping (`selfie` facliv; `connectid` ivm `connectid`, amr `[]`); `x-connectid` removed. |
| `resolveCommunityVerification` hard-coded to Community | Retarget to the level-parameterised resolver; keep a thin Community wrapper test and add a Vault wrapper at `VAULT_MIN_LEVEL = 18plus_estimated`. |
| Any test relying on a guard-side trigger of `acr_values`, or a login URL carrying `audience`/gated scope from plain login | Remove; plain login is audience-less. |
| Page tests for gated routes | None exist; new (Seam 5). |

---

## 7. Deferred by accepted gaps (do not expect these tests)

**Accepted gaps preserved by the golden fixture (shrink-only `KNOWN` entries in `test/golden/golden.test.js`).** Each `KNOWN` case asserts the violation still reproduces, so fixing the behaviour forces the entry and its fixture transcript to be removed deliberately; the future fix test is named:
- A missing `PERSONA_API_KEY` at `/continue` still triggers a Persona call with `Bearer undefined` (case `k.fetch.noApiKey`, invariant I9). Future fix test: with the secret absent, `/continue` makes no Persona call, withholds the gated scope, mints all-false claims and never redirects. (The execute path is not an accepted gap: a missing secret there makes no create call and no redirect, see Seam 2.)
- `onContinuePostLogin` does not remove a requested foreign gated scope (case `k.scopes.foreign`, invariant I3). Future fix test: a request carrying the other audience's gated scope has it removed by `onContinuePostLogin` as it is by `onExecutePostLogin` (mutation M11 guards the shared scope-withholding function used by `onExecutePostLogin`, the execute path).

Per criterion F: no access-token signature verification in the page guard (decode-only is tested; the unsigned `fakeJwt` helper stays; required before any bearer-accepting API/MCP endpoint); no expiry/re-verification tests (`verified_at` is audit-only); no withdrawal-of-consent tests; no test that Persona destroys data; no retry-limit/cooldown tests (the stored `not_of_age` record is deliberately not used to block, and a test asserting it does not block a re-attempt is in scope: decision table row 5 with an existing `last_attempts` entry still redirects); `facliv` as a loose fit for estimation is accepted and disclosed, not tested for adequacy; no FGA tests; no API/MCP independent-validation tests (later slices); Vault content tests (Slice 3). `/vault` stays the placeholder and is not wired before an 18+ inquiry is inspected (compliance condition); 18+ guard tests use synthetic fixtures labelled PROVISIONAL.

---

## 8. Test-completeness gate (used before `project-owner` marks 2a-ii Done)

Test-complete only when all hold. Granted and denied polarities are both mandatory for the compliance gate.

1. Seams 1-3 (Action) and Seams 4-5 (website) tests were written test-first (red-then-green evident or reported) and pass via the project test entry points. For the Action, `npm test` (`test/gates.js`) passes: load smoke ok, `node:test` total taken from node's own `# tests` count with no zero-test, missing-glob or test-less-file failure (currently 1196 Action tests: 86 behaviour plus 1110 golden (1109 cases plus the id-match test); storefront 112), and all 19 mutations killed (M16-M19: dropped `setMetadata`, inquiry id read from the query, removed create-failure catch, removed `canRedirect` guard). Test counts are re-taken from node's totals after the create-and-resume tests land. Lint is reported SKIPPED and never counted as a pass; the load smoke is a limited substitute for it. The golden fixture was not regenerated to make a comparison pass.
2. Access-denied paths are explicit and equal in weight to granted: guard (missing, false, wrong audience, wrong scope, cross-audience, malformed, incomparable levels, `16plus_*`-only against the Vault requirement) and Action (every section 3 failure yields no verification write and no verified mint). A happy-path-only suite fails the gate.
3. Closure (including 18plus_estimated implies only 16plus_estimated; incomparable pair), union-of-closures claims with four booleans always present, and provenance-precedence tests exist, plus both ACR regressions covering both entry paths.
4. The mint-only vs gated decision-table matrix (rows 1-9 and the additional trigger cases) passes, including refresh never redirecting and holders never redirected.
5. `last_attempts` write/clear/ignore rules, the no-PII/age/raw-response assertions, and the `osa/last_attempt` emission rule are covered; the `THRESHOLDS` config-only extension test exists (all through the handlers; invariants I1-I16 hold across the golden matrix).
6. Validation tests cover every criterion A clause individually and the full inquiry validation matrix (status completed; reference-id equal, different, absent; template per threshold; each per-verification matrix row including the NOT_REQUIRED-failure, ConnectID false/null, verified-wins, government-ID-only inconclusive, government-ID-plus-selfie and unknown-type cases), forged URL params, fail-closed API errors, key-name style tests, the create-call `reference-id` = `user_id` test, and the create-and-resume tests (redirect target and params, `auth0-domain` = request hostname, metadata set before redirect, every create failure fails closed, `canRedirect` false and refresh make no create or redirect, `/continue` reads the id only from transaction metadata and ignores the query, `reference_id_mismatch` writes nothing, API key never in output, log lines match the allowed pattern including `persona_create_failed`); criterion D allowlist/no-raw-response/no-logging assertions exist. Both polarities (pass and deny) present for every row.
7. Guard, page and proxy (Seam 6) tests cover: lazy `getAccessToken` for both audiences with status plus gated scopes, `VAULT_MIN_LEVEL = 18plus_estimated` (plus the one config-flexibility test), pages (i)-(iii) selection and content criteria (no auto-redirect, equal-weight go back, non-punitive page (ii) wording never stating or implying age, method-retained disclosure), and plain login never gated (criterion C). Existing tests retargeted per section 6.
8. Blocked items (section 4) are resolved with tests against observed facts, or carried forward by name in the verdict. The first build is test-complete for 16+ selfie and 16+ ConnectID as observed; government ID is offered but yields no level until observed (tested as inconclusive; the PROVISIONAL mapping fixture is blocked on OQ8 and named in the verdict); the 18+ paths and the `not_of_age`/`inconclusive` tests are PROVISIONAL and are named as such in the verdict until an 18+ selfie inquiry, an 18+ ConnectID inquiry and a failing run have been inspected (page (ii) tests stay blocked on the failing run, OQ6/OQ7). Tenant tests (OQ5, OQ9, OQ10; the section 4 register, which fake-`api` tests cannot cover) observed. `VAULT_MIN_LEVEL = 18plus_estimated` is decided; OQ1 (s 108 adequacy, open) and OQ3 (ConnectID accreditation, open fact) are carried forward; OQ2 is recorded, not required for 2a-ii.
9. Manual checklist (section 5) executed and reported with observed results.
10. Static checks: no other writer of `app_metadata.osa`; no Persona key, return route, or Management API client in `storefront/`; no `acr_values` used as a trigger anywhere; no `addScope` in the Action; no `osa/*` set on the ID token; no `require` of a local file and no ESM syntax in `age-verification.js` (also enforced by the load smoke).
11. Accepted gaps (section 7, including the two preserved `KNOWN` behaviours) are named in the sign-off, not hidden.
12a. Review item: the government-ID "not yet accepted" notice on page (i) stays until the government-ID yes/no age answer has been observed and mapped (OQ8); removing it is part of enabling government ID (with the mapping test rewritten against the observed location). A gate check that the notice is present while the mapping is PROVISIONAL.
12. Criterion G is covered (Seam 1 item 9, the government-ID matrix rows including the cannot-yield-a-level regression, section 3), page (i) lists all three methods with per-method consent and no promise that every method is accepted, and the government-ID plus selfie design question is reported to `solution-architect`.
13. Method is never a gate input: guard tests show `osa/ivm`, `osa/amr` and `osa/verification` method values do not alter the result (Seam 4); selfie-always-offered is a page (i) and template review check. 18+ paths are PROVISIONAL, `/vault` is not wired in 2a-ii, and 18+ guard tests use synthetic fixtures labelled provisional.

Verdict is issued to `project-owner` as test-complete or not, with the specific missing item.
