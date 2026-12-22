# ConnectID Verification: Result Mapping and Evidence

**Owner:** `oauth-oidc-jwt-specialist` (collaborating with `connectid-specialist` for ConnectID platform facts and `osa-compliance-specialist` for how the Act maps to these standards). **Scope:** how a ConnectID-completed verification is recorded (stored method value, level, and what reaches the access token and the display-only ID-token claim), why the method is provenance only, what the Sandbox inspection observed for ConnectID, and the one open fact recorded here (ConnectID accreditation). For the decisions and their rationale, see [`slice2a-design-note.md`](slice2a-design-note.md) (Decisions 1, 3, 4; Open Questions 3, 4, 7, 8); for the durable architecture, see [`solutionArchitecture.md`](../solutionArchitecture.md) (Principles 4, 8, 9). Persona API detail is in [`slice2a-persona-verification.md`](slice2a-persona-verification.md) and is not restated here.

**Status:** Mapping specified for the 16+ template and observation-supported there. `connect_id_over_18`, the failing/under-age run and the field-population guarantee remain unverified (see "Verified vs unverified"). ConnectID accreditation (design note, Open Question 3) is open. Re-signatures by `solution-architect` and `osa-compliance-specialist` against the design note are pending. Concept/demo project: production-grade items are marked "not needed for the demo".

---

## How a ConnectID result is recorded

| Where | Value |
|---|---|
| `app_metadata.osa.verifications[].method` | `connectid` |
| `app_metadata.osa.verifications[].level` | `16plus_verified` (16+ template); `18plus_verified` (18+ template, PROVISIONAL, see below) |
| Access token `osa/claims` | the four booleans, the union of the downward closures of the stored levels (the only assurance claim a resource reads) |
| ID token `osa/record` (display only) | one entry per stored record with `level`, `method`, `provider`, `verification_types`, `verified_at`, `inquiry_id`; kept in the session for the Identity Inspector and read by no gate |

The access token carries only `osa/claims` and `osa/last_attempt` (design note, Decision 1). No ACR, AMR or identity-verification-method claim is minted anywhere, so no registry of such values is used or needed.

The Action's validation rule (verification set exactly `{verification/digital-id-connect-id}`, status `passed`, and the threshold inquiry field boolean `true`) is specified in design note Decision 3 ("Level computation" and "ConnectID rules") and is not restated. The method is provenance only: access is decided solely by `aud` + `scope` + `osa/claims` (design note, Decision 1, "Consumer check"). Only the non-PII record (level, method, provider, verification types, inquiry ID, date) is stored (s 63F; design note Decision 1).

## Why the method is provenance only

**Level mapping.** A ConnectID result maps to `*_verified` and never to `*_estimated`: vendor material implies the age outcome rests on identity previously verified with the user's bank, whereas only the selfie path is a statistical estimate. That bank-verified basis is implied by vendor material (the user authenticates in their bank app; the bank must have verified their identity within the past five years; age is "confirmed using enrollment details with a trusted financial institution"), not stated in an API reference. The level name asserts nothing about adequacy under s 108 (design note, Open Question 1). The two-axis closure and mint rule are in design note Decision 1.

**Boundary with scope.** `scope` remains the authorization grant (RFC 6749 §3.3) and `osa/claims` the assurance fact. The stored method and the `osa/record` display claim are neither: the method is a log of what the user chose, and no gate may read `method` or `osa/record`.

**Why no authentication-method or verification-method claim is minted.** No resource needs method evidence to decide access, and the method is never a gate input, so the access token does not carry it. If a resource server later needs method evidence, it would be added as a new, separately specified claim after checking RFC 8176 and the current IETF drafts for a registered value, not by reusing an invented string.

## s 63DB relevance

The s 63DB position is recorded in [`slice2a-design-note.md`](slice2a-design-note.md), "4. ConnectID and s 63DB". Consequence for this document: until the accreditation fact (Open Question 3 below) is resolved, ConnectID is treated as a restricted means, and selfie is the non-government alternative.

## What the Sandbox inspection observed

From the read-only `scripts/persona-inspect/` runs, on the 16+ template. Persona-side detail: [`slice2a-persona-verification.md`](slice2a-persona-verification.md).

- The ConnectID result appears as a single `verification/digital-id-connect-id` with status `passed`. A selfie-completed inquiry from the same template shows only `verification/selfie`, so the methods are distinguishable by verification type.
- That verification has no checks and no age attribute.
- The age outcome is the inquiry field `connect_id_over_16`, observed boolean `true` on the 16+ template (null on the selfie path).
- `connect_id_over_18` on the 18+ template is unobserved.
- Inquiry status observed was `completed` only.

**Vendor statements (marketing and help-centre material, not API reference).** Per the [Persona/ConnectID press release](https://www.prnewswire.com/news-releases/persona-and-connectid-deliver-privacy-first-age-verification-for-the-australian-market-302747476.html) and the [Persona help article](https://help.withpersona.com/articles/4uFdUiZQuA2OqdGvNtBBC3), the relying party receives only an "Over 16" / "Over 18" claim, with no name, date of birth or documents. The over-18 claim appears only as a press-release example; Persona's help page gives detail only for over-16.

**Eligibility limit (design consideration).** Vendor material says ConnectID requires an Australian bank account at a participating bank (CommBank, NAB, Westpac and ANZ Plus are named), and Persona notes weaker coverage for 16-17 year olds. The ConnectID path may therefore fail for many users, which is a further reason the selfie alternative must always remain offered.

The redirect-URL value (`connect-id-over-16`) is unsigned and is never evidence. The returning query string is ignored entirely; the inquiry id comes only from Auth0 transaction metadata (see the Persona hand-off block in the [slice 2a design note](slice2a-design-note.md)).

## Open fact recorded here: ConnectID accreditation (Open Question 3)

Factual owner: `connectid-specialist`. This document only records it.

**Why it matters.** The accreditation fact determines how ConnectID is treated under s 63DB (see the section above). This document describes ConnectID as bank-backed and privately operated, and does not characterise it as government-backed.

**Current state of knowledge (not established).**
- ConnectID is described by Australian Payments Plus and Persona as "the first non-government identity exchange accredited by the Australian Government" ([press release](https://www.prnewswire.com/news-releases/persona-and-connectid-deliver-privacy-first-age-verification-for-the-australian-market-302747476.html)). That is a vendor claim, not an established fact.
- It is a privately operated, bank-backed identity exchange (Australian Payments Plus: BPAY, eftpos, NPP Australia). Any accreditation is for that exchange service, not necessarily for the age-claim product. A digitalidsystem.gov.au search snippet says accreditation "doesn't extend to other operators of the network" (snippet only; the page could not be opened).
- Secondary sources (GT Law, AU10TIX, Allens) are consistent with accreditation of the exchange.
- Primary register NOT read: the ACCC Digital ID Accredited Entities Register page returned 403 and digitalidsystem.gov.au timed out. Register to check: https://www.accc.gov.au/by-industry/digital-platforms-and-services/digital-id-regulation.

**Working conclusion.** Likely accredited as an exchange (TDIF lineage and Digital ID Act 2024 transition), but unconfirmed. The question stays open. Factual owner of resolving it: `connectid-specialist` (or the user checking the register). The ACCC register finding will be recorded here once checked.

## Verified vs unverified

**Observed (16+ template):** ConnectID is a distinct verification type separable from selfie; a passed verification plus `connect_id_over_16 === true` is a server-readable affirmative result; `reference-id` and template ID are present on the inquiry.

**User-confirmed, not independently verified:** the field is written by the Persona inquiry flow and cannot be overwritten by the user. Persona documentation says template fields can be set by user input, prefill, API update or redirect return, so the dual condition (passed verification AND field true) is retained as defence. Recommended, non-blocking: ask Persona support to document how the field is populated.

**Unverified (must not be assumed):**

- `connect_id_over_18` on the 18+ template, so `18plus_verified` via ConnectID is PROVISIONAL (Open Question 4).
- A failing, abandoned or under-age ConnectID run, so under-age cannot yet be distinguished affirmatively from a technical failure (Open Question 7; design note Decision 3, "Outcome rules").
- Government ID: each verification is evaluated on its own and yields a level only on an affirmative age result in a documented, observed place; government ID has none observed, so a completed government-ID check yields no level (neutral message) until observed, and a government-ID plus selfie inquiry where only the selfie age check qualifies yields `*_estimated` with method `selfie`. When observed, the provisional mapping is level `*_verified` with method `government_id` (Open Question 8; design note, "3. Persona configuration: per age threshold, config-only extension" and criterion G).
- ConnectID accreditation (Open Question 3).

If a later run contradicts an observation above, return the finding to `persona-specialist` and `solution-architect`; do not map ConnectID to `*_verified` by inference.

## Standards sources checked

Rechecked against the primary source where relied on: RFC 6749 §3.3 (scope). The access token carries no authentication-method or verification-method claim, so RFC 8176, OIDC Core `acr`/`amr` semantics and the `draft-skyfire-*` drafts are not relied on by this design. Not needed for the demo: a deeper standards review of any future method-evidence claim (see "Why no authentication-method or verification-method claim is minted").

## References

- Design note: [`slice2a-design-note.md`](slice2a-design-note.md), Decisions 1, 3, 4; Open Questions 2, 3, 4, 7, 8.
- Architecture: [`solutionArchitecture.md`](../solutionArchitecture.md), Principles 4, 8, 9.
- Persona API facts: [`slice2a-persona-verification.md`](slice2a-persona-verification.md), [`slice2a-persona-flow-confirmation.md`](slice2a-persona-flow-confirmation.md).
