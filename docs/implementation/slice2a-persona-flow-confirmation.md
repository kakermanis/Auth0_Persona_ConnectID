# Slice 2a: Persona API Flow Confirmation

**Owner:** `persona-specialist`. **Scope:** Persona API facts the Slice 2a Auth0 Post-Login Action depends on: inquiry creation, hand-off to Persona, `/continue` return, server-side inquiry fetch, status semantics, validation inputs, and what the API does and does not expose for method and age outcome. For the design and decisions see `docs/implementation/slice2a-design-note.md` (sections "Verification model, stored record, and token contract", "Step-up flow: Action-orchestrated, website decides from token claims", "Persona configuration: per age threshold, config-only extension", and "Acceptance Criteria"); for the method-to-level mapping, field paths and open items see `docs/implementation/slice2a-persona-verification.md`.  
**Status:** Documented API facts confirmed against current Persona docs (version 2026-09-29, checked 2026-10-14). The `auth0-verify` hand-off endpoint is expert-supplied and unconfirmed (section 1). Response shape for the selfie and ConnectID paths on the 16+ template observed in the Sandbox; the 18+ ConnectID path is confirmed working live on the demo tenant (the Action reads `connect_id_over_18`); the 18+ selfie path, failing or under-age runs and government ID are unobserved and tracked in `docs/implementation/slice2a-persona-verification.md`.

---

## Role of Persona in the design

The Auth0 Post-Login Action is the only component that talks to Persona: it creates the inquiry, sends the user to Persona, handles the return on `/continue`, and fetches the inquiry server-side. The Action computes the verification level only from that fetched inquiry. URL parameters are never evidence, and any Persona-supplied or URL-supplied hint is unsigned and never evidence. The Action never reads a birthdate; the only age signal used is Persona's per-method over-16/over-18 outcome (section 4).

There are two Persona inquiry templates, one per age threshold, held in Action secrets `PERSONA_TEMPLATE_ID_16PLUS` and `PERSONA_TEMPLATE_ID_18PLUS`. One template per threshold carries all methods (selfie, ConnectID, government ID; government ID has no observed age result and yields no level). The 18+ template is a clone of the 16+ template with an added inquiry field `connect_id_over_18`. Which template is used is chosen from the threshold the request requires (design note, section "Persona configuration: per age threshold, config-only extension").

## 1. Inquiry creation and hand-off (Action to Persona)

Creation source: `https://docs.withpersona.com/api-reference/inquiries/create-an-inquiry.md`. The hand-off endpoint is not in Persona's public docs (see below).

Create: `POST https://api.withpersona.com/api/v1/inquiries`, same auth and version/inflection headers as section 3.

- `inquiry-template-id`: the threshold's template ID (`itmpl_...`).
- `reference-id`: the Auth0 `user_id`, sent in the top-level `reference-id` field. Persona lists that field as deprecated; it still works in the user's existing inquiries. `meta.auto-create-account-reference-id` is the documented replacement and a later option. The reference-id exists on an inquiry only if supplied at creation, so it is always passed.
- The create call has a timeout and fails closed. The returned inquiry ID is stored in Auth0 transaction metadata.

Hand-off: the Action calls `api.redirect.sendUserTo` to

`https://withpersona.com/integrations/auth0-verify?inquiry-id=<id>&auth0-domain=<tenant host>`

This endpoint and its parameters were supplied by a Persona technical expert and are not in Persona's public docs. The endpoint is confirmed working live, end to end, for the 16+ ConnectID path on the demo tenant (redirect, verification, return to `/continue`, `app_metadata` written). The host is `withpersona.com`, not `inquiry.withpersona.com` (the latter redirects to Persona's home page). It recovers Auth0's state and returns the user to the tenant's `/continue`. Auth0 state handling is the Action's concern (design note, section "Step-up flow: Action-orchestrated, website decides from token claims").

Still to confirm live:

- Custom-domain handling for `auth0-domain`.
- Sandbox vs Production behaviour.

## 2. Return on `/continue`

- Nothing in the returning query string is trusted. The inquiry ID is read from transaction metadata, and the outcome is read only by the back-channel fetch in section 3.
- The user can reach `/continue` without completing the inquiry, so `onContinuePostLogin` re-derives the threshold server-side and always fetches the inquiry.
- How Auth0 exposes the request inside `onContinuePostLogin` is an Auth0 detail for `auth0-specialist`.

## 3. Server-side inquiry fetch

Source: `https://docs.withpersona.com/api-reference/inquiries/retrieve-an-inquiry.md`

- Endpoint: `GET https://api.withpersona.com/api/v1/inquiries/{inquiry-id}?include=verifications`.
- Auth: `Authorization: Bearer <API key>` (required). The key is an Action secret and is never in the website.
- Optional headers: `Persona-Version` (the retrieve page lists 2026-09-29 and earlier), `Key-Inflection` (`camel`, `kebab`, `snake`). Pin both explicitly in the Action so the response shape is stable (the observed shape was captured with `Key-Inflection: kebab`); the version to pin is a decision for `auth0-specialist` with the user.
- `include` controls which related resources are serialized in `included`; without `include=verifications` the verification objects are not expanded.
- Relevant response fields (observed, kebab inflection; top-level attributes and relationships are kebab-case, inquiry field names and check names are snake_case):
  - `data.attributes.status`
  - `data.attributes.reference-id` (nullable string)
  - `data.attributes.completed-at`, `failed-at`, `expired-at`, `decisioned-at` and other timestamps (mostly nullable)
  - `data.relationships.inquiry-template.data.id`: the template the inquiry was created from (Dynamic Flow; `template` is Legacy 2.0 only and was not present)
  - `data.relationships.verifications` and `included[]` objects of type `verification/*`
  - `data.attributes.fields`: each entry is `{type, value}`; the schema depends on the template (for this project: `connect_id_over_16`, `connect_id_over_18` on the 18+ template, `selfie_age_estimated`, and others)

The inquiry response also carries sensitive material that the Action must never persist or log: the selfie verification includes biometric photo and video URLs and similarity scores, and `fields` can include birthdate and government-ID values. The Action reads only the fields named in section 4.

Endpoint host: `api.withpersona.com`, as on the retrieve page; the inspection script uses it by default and it answered for the user's Sandbox key.

## 4. Validation criteria (fail closed)

The Action accepts an inquiry as grounds for a verified level only if all hold, mirroring design note section "Acceptance Criteria":

1. The fetch succeeds (any Persona API error fails closed).
2. `data.attributes.status` is `completed` (the only terminal-success value observed; section 5).
3. `data.attributes.reference-id` equals the logged-in Auth0 `user_id`.
4. `data.relationships.inquiry-template.data.id` equals the configured template for the threshold the user attempted (re-derived server-side at `/continue`).
5. The method is the `type` of the `included[]` verification objects (matched to `data.relationships.verifications.data[]`), and the age outcome is read for that method:
   - `verification/selfie` with status `passed` (level `*_estimated`): the check `selfie_age_threshold_comparison` in that verification's `attributes.checks[]` has status `passed`. The verification status alone is not enough.
   - `verification/digital-id-connect-id` with status `passed` (level `*_verified`): `data.attributes.fields.connect_id_over_16` (16+ template) or `fields.connect_id_over_18` (18+ template) is boolean `true`.
   - Any other verification type has no observed age result and yields no level. Each verification is evaluated on its own; the `*_verified` one wins if several qualify. A government-ID verification has no observed age result, so a completed government-ID inquiry yields no level (neutral message) until observed (design note, sections "3. Persona configuration: per age threshold, config-only extension" and "Acceptance Criteria" (criterion G)).

Anything not derivable, missing, null, of unexpected type, or an unknown new status value fails closed. The full mapping and field paths are in `docs/implementation/slice2a-persona-verification.md`.

## 5. Inquiry status semantics (as documented)

Source: `https://docs.withpersona.com/model-lifecycle.md`; value list from the retrieve-inquiry page.

Documented values: `created`, `pending`, `completed`, `expired`, `failed`, `needs_review`, `approved`, `declined`. The retrieve page warns the list may grow.

| Status | Documented meaning |
|---|---|
| `created` | Set when the inquiry is first created |
| `pending` | Set when the end user submits a document or begins a verification |
| `completed` | Set when the end user reaches the Completed screen |
| `failed` | Set when the end user reaches the Failed screen |
| `expired` | Set when the inquiry exceeds 24 hours, or the configured duration, after creation |
| `needs_review`, `approved`, `declined` | Applied through post-inquiry processes (workflows) or manually |

Consequences for the Action:

- There is no `abandoned` status. A user who walks away ends as `created`/`pending` and later `expired`.
- `failed` is defined only as the user reaching the Failed screen. No reason code is documented for it, so `failed` cannot by itself distinguish under-age from a technical or fraud failure.
- `completed` is defined by the user reaching the Completed screen, not by verification outcomes. It does NOT by itself prove the age check passed: the observed selfie inquiry was `completed` with `verification/selfie` passed while its age outcome lives only in the check `selfie_age_threshold_comparison`. Outcome decisions in the post-inquiry phase (`approved`, `declined`, `needs_review`) exist only if the template or a workflow sets them; none were observed.
- Observed: both the selfie and the ConnectID inquiries ended `completed`. The Action treats `completed` as terminal success and additionally requires the explicit age pass for the method (section 4). A non-qualifying user is expected to come back `failed` or with a false age outcome; this is UNOBSERVED (see section 8).
- `pending`, `created`, `expired`, `failed`, `needs_review`, `declined` and unknown values are non-success: no verification write, neutral outcome (design note, section "Step-up flow: Action-orchestrated, website decides from token claims").

## 6. Webhooks

Not used. The design has no webhook (see the design note). The Action's synchronous fetch on `/continue` is the only source of the outcome.

## 7. What the documented API does and does not expose

Source: retrieve-an-inquiry page; `https://docs.withpersona.com/api-reference/verifications/selfie-verifications.md`; `https://docs.withpersona.com/verification-checks.md`; `https://docs.withpersona.com/2026-09-29/llms.txt`.

Documented:

- Method: the `verifications` relationship, with `verification/*` objects in `included`, shows which verification types ran. Verification status values: initiated, submitted, tentatively_passed, tentatively_failed, passed, failed, requires_retry, skipped, canceled, confirmed (some type-specific).
- Checks: each verification may have checks with status (passed, failed, not_applicable, pending), required/not required, and category. Reasons are referred to a Help Center article, not defined in the API reference.
- The inquiry object has no dedicated age attribute and no attribute stating the method used; the method is the type of the included verification.
- `failed` has no documented reason.

Observed in the Sandbox (16+ template; `scripts/persona-inspect/inspectResult.txt`, `shapeResult.txt`):

- Selfie path: only `verification/selfie` (status `passed`). The age outcome is the check `selfie_age_threshold_comparison` (`passed`, requirement `not_required`). Other checks can fail without failing the verification (`selfie_glasses_detection` was `failed` while the verification passed), so verification status does not prove the age. The inquiry field `selfie_age_estimated` exists (number). The raw verification carries photo and video URLs, similarity scores and face coordinates, which must never be persisted or logged.
- ConnectID path (same 16+ template): only `verification/digital-id-connect-id` (status `passed`), with no checks and no age attribute. The age outcome is the inquiry field `connect_id_over_16` (boolean, observed `true`), populated by the inquiry flow after completion. Fetching the verification individually (`GET /verifications/{id}`, the script's `verifications` command) was also run on a real 16+ ConnectID inquiry and returned only the shared attributes (status, timestamps, country-code, redacted-at, tags), with no checks and no age attribute, exactly as in `include=verifications`. The Action therefore needs only one call, `GET /inquiries/{id}?include=verifications`. That a user cannot overwrite it is user-confirmed, not independently verified. ConnectID is therefore visible in the API.
- `reference-id` is present only when supplied at inquiry creation.

Unobserved:

- The 18+ selfie path (which check name reflects an 18 threshold), a failing or under-age run for either method, and an under-age government-ID run. Nothing documented or observed separates under-age from a technical or fraud failure.

## 8. Open items

Settled by observation on the 16+ template: method discoverability for selfie and ConnectID, the age-outcome location for each, and `completed` as the terminal-success status.

Still open, to verify after the build (UNOBSERVED), with run instructions in `docs/implementation/slice2a-persona-verification.md`:

- The `auth0-verify` hand-off checks listed in section 1.
- An 18+ selfie run.
- A failing or under-age run for each method, including whether under-age can be distinguished from a technical or fraud failure (gates whether a not-confirmed page can be built; design note, section "Open Questions / Risks").
- The 18+ selfie path and government ID are PROVISIONAL. The 18+ ConnectID path is confirmed live: ConnectID reports the over-18 answer in the inquiry field `connect_id_over_18`, which the Action reads. The inspection step and the template-publishing checklist are in `docs/implementation/slice2a-persona-verification.md`, section "18+ paths".
- Government ID: a real 16+ run was observed (three `verification/government-id` entries from in-flow retries; the check `id_age_comparison` is undocumented publicly and showed `passed` with no metadata even on failed entries). Until its minimum age is configured and an under-age run is seen to fail, a government-ID completion yields no level. Details and remaining steps: `docs/implementation/slice2a-persona-verification.md`, section "Government-ID observation checklist".

## References

- `docs/implementation/slice2a-design-note.md`; `docs/implementation/slice2a-persona-verification.md`; `docs/implementation/slice2a-auth0-dashboard-setup.md`
- `https://docs.withpersona.com/api-reference/inquiries/create-an-inquiry.md`
- `https://docs.withpersona.com/api-reference/inquiries/retrieve-an-inquiry.md`
- `https://docs.withpersona.com/model-lifecycle.md`
- `https://docs.withpersona.com/verification-checks.md`
- `https://docs.withpersona.com/api-reference/verifications/selfie-verifications.md`
