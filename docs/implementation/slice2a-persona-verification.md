# Slice 2a: Persona API Verification Review

**Owner:** `persona-specialist`. **Scope:** Method-to-level mapping, validation rule field paths and the remaining open Persona verification items for Slice 2a, plus how to run the read-only inspection scripts in `scripts/persona-inspect/`. Persona API facts are in `docs/implementation/slice2a-persona-flow-confirmation.md`; decisions are in `docs/implementation/slice2a-design-note.md` (sections "Verification model, stored record, and token contract" and "Persona configuration: per age threshold, config-only extension", and "Open Questions / Risks").  
**Status:** Selfie and ConnectID paths on the 16+ template observed in the Sandbox (documentation checked 2026-10-14, API version 2026-09-29). The 18+ ConnectID path is confirmed working live on the demo tenant (2026-10-22). The 18+ selfie path, a failing or under-age run and government ID are unobserved; see "Open items".

---

## Design in one paragraph

Two Persona templates, one per age threshold (`PERSONA_TEMPLATE_ID_16PLUS`, `PERSONA_TEMPLATE_ID_18PLUS`); the 18+ template is a clone of the 16+ template with an added field `connect_id_over_18`. One template per threshold carries all methods (selfie, ConnectID, government ID; government ID has no observed age result and yields no level). The Action alone redirects out (passing `reference-id`), handles `/continue`, and fetches the inquiry server-side with its verifications. The level is computed only from that fetched inquiry, failing closed. URL parameters, including any `connect-id-over-16` style redirect parameter, are unsigned and never evidence. See the design note, section "Persona configuration: per age threshold, config-only extension", and `docs/implementation/slice2a-persona-flow-confirmation.md`.

## Method-to-level mapping

| Verification type present in `included[]` | Level at the attempted threshold | Method recorded in `app_metadata.osa.verifications[]` (design note, section "Verification model, stored record, and token contract") |
|---|---|---|
| `verification/selfie` | `*_estimated` | method value `selfie` |
| `verification/digital-id-connect-id` | `*_verified` | method value `connectid` |
| `verification/government-id` (observed; age check unconfigured) | yields no level until `id_age_comparison` is configured and an under-age run is seen to fail (see "Government-ID observation checklist"); then `*_verified` (provisional) | none yet; method value `government_id` (provisional) |

Any other or unrecognised verification type has no observed age result and yields no level. Each verification is evaluated on its own: a level is yielded only on an affirmative age result in a documented, observed place, and if several qualify the `*_verified` one wins. A government-ID verification, alone or alongside a selfie, has no observed age result so contributes nothing (a selfie alongside it can still qualify on its own) (design note, sections "3. Persona configuration: per age threshold, config-only extension" and "Acceptance Criteria", criterion G). The method is a provenance log and never a gate input. Method and age outcome are separate reads: the verification type gives the method, the age outcome is read from the location named for that method below.

## Validation rule field paths

All paths are on the response of `GET /inquiries/{id}?include=verifications` with `Key-Inflection: kebab`. Top-level attributes and relationships are kebab-case; inquiry field names and check names are snake_case.

Common to every method:

| Rule | Path |
|---|---|
| Inquiry reached terminal success | `data.attributes.status` equals `completed` (only value observed so far) |
| Inquiry belongs to this user | `data.attributes.reference-id` equals the Auth0 `user_id` (present only when supplied at inquiry creation, so the Action's redirect must pass it) |
| Inquiry is for the attempted threshold | `data.relationships.inquiry-template.data.id` equals the configured template ID for that threshold |
| Method | the `type` of the `included[]` objects whose ids appear in `data.relationships.verifications.data[]` |

Per method (age outcome):

| Method | Verification | Age outcome path |
|---|---|---|
| Selfie | `verification/selfie` with `status` `passed` | the check named `selfie_age_threshold_comparison` in that verification's `attributes.checks[]` has `status` `passed` |
| ConnectID | `verification/digital-id-connect-id` with `status` `passed` | `data.attributes.fields.connect_id_over_16` (16+ template) or `fields.connect_id_over_18` (18+ template) is boolean `true` |

Rules specific to what was observed:

- Selfie: the verification status alone does not prove the age. `selfie_age_threshold_comparison` has requirement `not_required`, and a verification passed while another `not_required` check (`selfie_glasses_detection`) was failed. The Action must read the age check itself. The numeric field `fields.selfie_age_estimated` exists but is never persisted.
- ConnectID: the `digital-id-connect-id` verification has no checks and no age attribute; the inquiry field is the only age outcome. The field is populated by the inquiry flow after completion. That a user cannot overwrite it is user-confirmed, not independently verified. The redirect-URL value is unsigned and never evidence.
- Data that must never be persisted or logged: the raw selfie verification response contains biometric, photo and video URLs and similarity data (for example `left-photo-url`, `center-photo-url`, `right-photo-url`, `photo-urls`, `video-url`, `*-similarity-score*`, face coordinates). The Action reads only the fields named above. Do not log the raw response.
- Anything missing, null, non-boolean where boolean is expected, or an unexpected type or status fails closed.

## What was observed

Observed in the Sandbox with `inspect` and `shape` (outputs in `scripts/persona-inspect/inspectResult.txt` and `shapeResult.txt`) and two ConnectID `inspect` outputs:

- Selfie on the 16+ template: only `verification/selfie` is included, status `passed`; inquiry status `completed`; `reference-id` present (`auth0|...`, length 30) because it was supplied at creation; template appears under `inquiry-template`. `fields.connect_id_over_16` is null on this path.
- ConnectID on the same 16+ template: only `verification/digital-id-connect-id`, status `passed`, with no checks and no age attribute; `fields.connect_id_over_16` is boolean `true`.
- Fetching each verification individually (`GET /verifications/{id}`, the `verifications` command) was run on a real 16+ ConnectID inquiry and returned only the shared attributes (status, timestamps, country-code, redacted-at, tags): no checks, no age attribute, exactly as in `include=verifications`. The Action needs only ONE call, `GET /inquiries/{id}?include=verifications`; the ConnectID age outcome is the inquiry field `connect_id_over_16` (16+, observed) or `connect_id_over_18` (18+, unobserved).
- One template per threshold carries all methods.
- Inquiry status observed: `completed` only.

## Open items

Settled by observation (16+ template):

1. Method is discoverable: selfie and ConnectID appear as distinct `verification/*` types.
2. The age outcome location per method (table above).
3. ConnectID is visible in the API, and `connect_id_over_16` is an API inquiry field.
4. `completed` is the terminal-success status for both observed paths.

Still open, to verify after the build (all UNOBSERVED):

- An 18+ selfie run, to confirm `selfie_age_threshold_comparison` reflects the 18 threshold.
- A failing or under-age run, for each method. The expectation is that a non-qualifying user comes back `failed` or with the age check or field false; this is not observed. Until it is, under-age cannot be affirmatively distinguished from a technical or fraud failure, so the neutral message is used for every non-success (design note, "Open Questions / Risks").
- A government-ID run. Such inquiries have no observed age result and yield no level until observed; see "Government-ID observation checklist".
- Which `Persona-Version` to pin (the Action should pin the version the inspection output was captured under; docs: `https://docs.withpersona.com/versioning.md`).

## 18+ paths

The 18+ ConnectID path is confirmed live: ConnectID reports the over-18 answer in the inquiry field `connect_id_over_18`, which the Action reads. The 18+ selfie path is PROVISIONAL until an 18+ selfie inquiry shows which check reflects the 18 threshold; government ID stays provisional (see the checklist below).

**Template-editing checklist.** A field added to a template exists only as a draft until the template is published; an unpublished 18+ template yields inquiries with `connect_id_over_16` null and no `connect_id_over_18`, and the Action then correctly fails closed. After editing a template, publish it, create a new inquiry, and confirm the field list with `inspect.mjs` before testing. To inspect an inquiry, run from the repo root with a Sandbox key:

- `node scripts/persona-inspect/inspect.mjs inspect inq_xxx`
- `node scripts/persona-inspect/inspect.mjs verifications inq_xxx`

Look for: the `verification/*` types present (selfie and/or `digital-id-connect-id`; any `government-id` has no observed age result); for selfie, the status of `selfie_age_threshold_comparison`; for ConnectID, the value of `fields.connect_id_over_18` (boolean `true`); `reference-id` equal to the Auth0 `user_id`; and the template id equal to the 18+ template.

## Government-ID observation checklist

Observed (user's real Sandbox run, 16+ template): one inquiry with THREE `verification/government-id` entries (`failed`, `failed`, `passed`), the result of in-flow retries.

- Both failures were the REQUIRED check `id_electronic_replica_detection` (reason `replica_detected`).
- No selfie verification is in this path: `id_selfie_comparison` was `not_applicable` (`no_selfie`).
- Check `id_age_comparison` had status `passed`, reasons `-` and no metadata on ALL THREE verifications, including the two failed ones (category `user_action_required`, requirement `not_required`). It therefore reflects no threshold evidence yet.
- `id_age_inconsistency_detection` was `not_applicable` (`disabled_by_check_config`).
- The verification attributes include birthdate, name, address, document number and photo URLs. These are sensitive: never read, stored or logged. On the inquiry, `fields.birthdate` was populated while `connect_id_over_16` and `selfie_age_estimated` were null.

Documentation: `id_age_comparison` is NOT documented in the public Persona docs. It was not found in https://docs.withpersona.com/llms.txt, https://docs.withpersona.com/2026-09-29/verification-checks.md or the OpenAPI spec; it appears only in the dashboard-only checks reference table. Persona's product page lists "minimum age requirements" as a configurable government-ID check; that this is `id_age_comparison` is plausible but UNCONFIRMED. The government-ID verification page (https://docs.withpersona.com/2026-09-29/api-reference/verifications/government-id-verifications.md) names no age check.

Privacy principle (design note, section "3. Persona configuration: per age threshold, config-only extension"; `docs/solutionArchitecture.md`, Principle 10): the Action never reads or computes an actual age, date of birth or band, only Persona's yes/no. The ONLY admissible government-ID rule is therefore: the `verification/government-id` status is `passed` AND its check `id_age_comparison` is `passed`, and only after the user has configured that check's minimum age in the Persona dashboard (16 on the 16+ template, 18 on the 18+ template) and has observed an under-age government-ID run FAIL. Until then a government-ID completion yields no level (neutral message). Once admitted, the provisional mapping is `*_verified`, `osa/amr []`, `osa/ivm ['phy']`.

Still to do (names and types only; never print values), then run `inspect` and `verifications` (see "How to run the inspection"):

1. Configure the minimum age on `id_age_comparison` in the dashboard and record where that setting lives.
2. Run an under-age government-ID inquiry and confirm `id_age_comparison` fails with a reason and the verification fails.
3. Confirm whether `id_age_comparison` is `required` or `not_required` once configured. A `not_required` check can fail while the verification passes (as seen for selfie), so the Action must read the check itself.
4. Record the retry behaviour: multiple `verification/government-id` entries per inquiry, where a failed one never qualifies and never blocks a passed one. Confirm that a passed entry's own `id_age_comparison` must be `passed`.
5. Confirm no age-related value is user-writable (prefill, API update, redirect return).
6. Observe a selfie accompanying the ID (combined set): which verification types appear and where each age result sits.

See the design note, sections "3. Persona configuration: per age threshold, config-only extension", "Acceptance Criteria" (criterion G) and "Open Questions / Risks" (item 8).

## How to run the inspection

Read-only (GET only), zero dependencies, Node 18+. Output is an allowlist: status, masked IDs, timestamps, verification types and statuses, check name/status/category/requirement/reasons, and boolean age-ish values. Names, dates of birth, addresses, document numbers, media URLs and raw responses are never printed or written, and the key is never echoed. Commands (see the script header in `scripts/persona-inspect/inspect.mjs`):

- `list [--template itmpl_xxx] [--status completed] [--limit n]`: recent inquiries, to pick examples.
- `inspect <inq_id>`: status, masked template and `reference-id`, inquiry field names, age-related fields, and each included verification with its checks.
- `shape <inq_id>`: the JSON path and type structure of the whole response, no values.
- `verifications <inq_id>`: fetches the inquiry, then `GET /verifications/{id}` for each verification individually, printing the allowlisted summary and a values-free key-path listing per verification.

Example, from the repo root (use a Sandbox key; prefix the line with a space if `HISTCONTROL=ignorespace` is set):

`PERSONA_API_KEY=persona_sandbox_xxx node scripts/persona-inspect/inspect.mjs inspect inq_xxx`

Optional env: `PERSONA_VERSION` (sent as `Persona-Version`; otherwise the key's configured version applies) and `PERSONA_BASE_URL` (default `https://api.withpersona.com/api/v1`). `Key-Inflection: kebab` is always sent. Offline check without a key: add `--fixture scripts/persona-inspect/fixture-inquiry.json` (or `fixture-connectid.json`, `fixture-list.json`). The fixtures are SYNTHETIC test data for the script only, not real API output. `fixture-connectid.json` mirrors the observed ConnectID shape (no checks, no age attribute on the verification, `connect_id_over_16` as an inquiry field); `fixture-inquiry.json` is a hand-built selfie-style example and its field and check values are not evidence of real API shape.

For the open runs above, report per method and template: the `verification/*` types, each verification's status, each check's name/status/requirement, the age field values, and the inquiry status. The output contains no PII. If the allowlist hides something needed, do not widen it to print values; ask `persona-specialist` for a targeted change.

## References

- `docs/implementation/slice2a-design-note.md`; `docs/implementation/slice2a-persona-flow-confirmation.md`
- `scripts/persona-inspect/inspect.mjs`; `scripts/persona-inspect/inspectResult.txt`; `scripts/persona-inspect/shapeResult.txt`
- `https://docs.withpersona.com/api-reference/inquiries/retrieve-an-inquiry.md`
- `https://docs.withpersona.com/api-reference/verifications/selfie-verifications.md`
- `https://docs.withpersona.com/verification-checks.md`
- `https://docs.withpersona.com/model-lifecycle.md`
- `https://docs.withpersona.com/2026-09-29/llms.txt`
