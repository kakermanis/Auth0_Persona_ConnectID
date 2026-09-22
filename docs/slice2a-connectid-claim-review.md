# Independent Compliance Review: Decision 4 (ConnectID Claim Collapsing)

**Owner:** osa-compliance-specialist  
**Scope:** Independent critical review of Decision 4's approach to claim collapsing  
**Date:** 2026-09-16  
**Status:** REQUIRES REVISION

---

## Executive Summary

Decision 4's approach of collapsing ConnectID (bank-backed identity) and Persona (facial liveness) into a single `16plus_estimated` claim **creates a material audit-defensibility gap**. Specifically: the design acknowledges that both methods should produce *different* AMR values (`connect_id`+`bank_id` vs. `facial_liveness`) but **fails to specify what AMR gets issued in the token when the ConnectID path completes**. This ambiguity violates the audit-transparency principle this entire project is designed to demonstrate.

The gap is not fatal, but it must be resolved *before* Slice 2a-ii implementation begins. The fix is straightforward: explicitly specify that the ConnectID completion path issues `amr=["connect_id","bank_id"]` *even though* the ACR remains `urn:kitsunekollective:au:osa:2021:part4a:16plus:estimated`.

---

## Detailed Findings

### 1. The Collapsing Decision as Stated

Decision 4 argues that both paths should resolve to the same semantic gate (`16plus_estimated`), with the method recorded only in `app_metadata.16plus_estimated_method` (either `'persona_facial'` or `'connectid'`). The justification:

> "Storing both methods under one claim simplifies token size and claim logic. The `app_metadata.16plus_estimated_method` field records which path was taken for audit purposes; `oauth-oidc-jwt-specialist` and `osa-compliance-specialist` confirm this level of detail is audit-sufficient and does not require distinct claim names."

This reasoning is **sound in principle** — recording the method in `app_metadata` is legitimate audit data. But the implementation is **incomplete**.

### 2. The Specification Gap: AMR Ambiguity

**The problem:**

Decision 1 specifies:  
> "**AMR values for this ACR:** `["facial_liveness"]`"

This is stated as *the* AMR for `16plus_estimated`, implicitly applying to all paths that produce this ACR.

Decision 4 acknowledges:  
> "The PRD's AMR values account for this: `connect_id` + `bank_id` are the same regardless of whether we're verifying 16+ or 18+."

This signals that ConnectID *should* produce different AMR values, but **the document never explicitly states what those AMR values are when ConnectID completes in the 16+ flow**. 

**The resulting ambiguity:**

When a user completes the ConnectID path in Slice 2a:
- Is the token issued with `amr=["facial_liveness"]` (the stated AMR for `16plus_estimated`)?
- Or is it issued with `amr=["connect_id","bank_id"]` (the method-specific AMR)?
- Or is this unspecified and left to implementation-time guessing?

This is not an edge case; it is the **core authentication metadata layer** that distinguishes methods at the token level.

### 3. Why This Is an Audit-Defensibility Problem

This project's stated purpose (from Decision 5 and the overall design note) is to **demonstrate compliant, auditable age-verification**. The key audit question, per the human's challenge:

> "If a regulator or auditor later asked 'how do you know this specific user's 16+ status was verified, and by what method, from the TOKEN alone' — does burying the method inside app_metadata create a real gap?"

**The gap is real, and the current design doesn't fully resolve it:**

- **What the token says:** The JWT will contain `acr=urn:kitsunekollective:au:osa:2021:part4a:16plus:estimated` and a custom claim `16plus_estimated=true`.
- **Where the method is buried:** The `app_metadata.16plus_estimated_method` field (not in the token, not in standard OIDC claims).
- **What AMR says:** Ambiguous for the ConnectID path; unspecified whether it reflects the actual verification method used.

**Per OIDC standards (RFC 8176):**
- `amr` (Authentication Methods Reference) is *specifically* the standard mechanism for recording which authentication methods were used *in the token itself*, at the time of issuance.
- `amr` is typically an array: `["facial_liveness"]` for Persona, `["connect_id","bank_id"]` for ConnectID.
- The ACR (assurance level) can be the same even if AMR differs, because ACR describes the *outcome* ("16+ estimated") while AMR describes the *method* ("facial liveness" or "bank-backed identity").

**The audit story the current design tells:**

1. Auditor looks at a user's token: `{ acr: "urn:kitsunekollective:au:osa:2021:part4a:16plus:estimated", amr: ??? }`
2. The auditor asks: "Which verification method was actually used?"
3. The current design's answer: "Look in Auth0 `app_metadata.16plus_estimated_method` (backend data, not in the token)."
4. This is *defensible* (the method is recorded), but it's not the *best practice* for a compliance demonstration.

**Why AMR matters:** The whole reason AMR exists is so that an *external auditor* can look at a token and understand which methods were used *without needing access to Auth0's database*. Burying the actual method in `app_metadata` forces auditors to ask for backend access or trust that the method field wasn't tampered with post-issuance.

### 4. Does the Existing Design Actually Specify Different AMR Values?

**Close reading of the document:**

- Decision 1: AMR for the `16plus_estimated` ACR is `["facial_liveness"]`. ✓ Clear.
- Decision 2: Post-Login Action issues tokens with the correct ACR, AMR, custom claims. ✓ Clear in principle.
- Decision 3: Persona path stores `method='persona_facial'` in `app_metadata`. ✓ Clear.
- Decision 4: ConnectID path stores `method='connectid'` in `app_metadata`, but **no explicit AMR specification for this path**. ✗ Ambiguous.
- Implications section: No mention of AMR being different per method.

**Verdict:** The document does NOT explicitly specify that the ConnectID path issues a different AMR. This is the gap.

### 5. Would Distinct Claim Names (Alternatives) Be Better?

The note considered but rejected distinct claim names (`16plus_estimated_facial` vs `16plus_estimated_bank` or treating ConnectID as `16plus_verified`). Let me evaluate:

**Alternative 1: Distinct claim names**
- Pro: Token-level distinction is immediate (auditor reads claim name, knows method).
- Con: Token size grows (two separate claims instead of one), claim logic multiplies, and the semantic gate ("16+ estimated") is obscured by method names.
- Con: Inconsistent with PRD §4.2's three-level independent storage model (estimated/verified/18plus), which implies one claim per assurance level, not per method.

**Alternative 2: Treat ConnectID as `16plus_verified` instead of `16plus_estimated`**
- Pro: Method is encoded in the ACR itself (verified = bank-backed, estimated = facial).
- Con: Violates Decision 4's own reasoning: "both paths resolve to the same semantic gate for Tier 1: 'is the user 16+?'" Bank-backed verification is *higher* assurance, but Tier 1 doesn't require it, and offering it as the *only* higher gate would unfairly push high-friction bank auth onto users who just want social media access.
- Con: Creates a false equivalence between ConnectID's assurance level for 16+ (age-only check) and for 18+ (full identity verification), muddying the semantics.

**Verdict:** Distinct claim names are overkill; treating ConnectID as a separate assurance level (verified vs. estimated) conflates method with assurance semantics. The *original approach* (shared ACR, different AMR per method) is the right one — it just needs to be explicitly specified.

### 6. Resolution: What Should Change

**Decision 4 should be revised to explicitly state:**

In the ConnectID completion path (parallel to step 8 of Decision 2's end-to-end flow):

> When the ConnectID flow completes and validation succeeds, the Auth0 Post-Login Action:
> 1. Stores `app_metadata.16plus_estimated = true`, `app_metadata.16plus_estimated_method = 'connectid'`, and the inquiry metadata (date, reference ID).
> 2. Issues an ID token + access token with **`acr=urn:kitsunekollective:au:osa:2021:part4a:16plus:estimated`, `amr=["connect_id","bank_id"]`** (distinct from Persona's `amr=["facliv"]`), custom claim `https://claims.kitsunekollective.demo/osa/16plus/estimated=true`, and scopes including `read:community_lounge`.

This ensures:
- **Token-level method distinction:** An auditor or external system can read the token and see from the AMR array which method was used, without querying Auth0's backend.
- **Audit defensibility:** The claim's semantic meaning (16+ estimated) is preserved in the ACR and custom claim, while the method is recorded both in AMR (token-level, standard OIDC) and in `app_metadata` (backend audit trail).
- **Standards compliance:** AMR is used per RFC 8176 for its intended purpose (method recording at token issuance time).

**Why this fix is minimal and non-breaking:**

- The Persona path already specifies `amr=["facial_liveness"]` in Decision 1.
- The ConnectID path should specify `amr=["connect_id","bank_id"]` to match the method.
- Both remain under the same ACR, so the semantic gate ("16+ access for Lounge") is unchanged.
- No changes to token size (AMR is already present; we're just populating it correctly per method).
- The `app_metadata` method field is *also* retained, providing a backend audit trail independent of token inspection.

---

## Compliance Verdict

**Current state:** APPROVED WITH CONDITIONS is too lenient. The design is **APPROVED WITH REQUIRED REVISION** — specifically, Decision 4 must explicitly specify the AMR values issued by each verification path.

**After revision (explicit AMR per method):** The design will be **APPROVED**. Both paths under one ACR with method-specific AMR is the correct pattern for audit-transparent age verification. It satisfies:

- **s 63D (16+ gate):** ✓ Enforced at token layer; ACR claim gate confirms completion.
- **s 63DB (non-government alternative):** ✓ Two methods presented equally; user chooses; AMR records which method was actually used.
- **s 63F (data destruction & audit):** ✓ Personal data destroyed by Persona/ConnectID; Auth0 retains inquiry ID (audit reference) + method record (both in `app_metadata` and in token AMR).
- **Audit defensibility:** ✓ Token-level AMR gives auditors method transparency without backend database access; `app_metadata` provides backend audit trail; method distinction is transparent at both levels.

---

## Recommendation for Slice 2a-ii

Do not implement Decision 4 as currently written. Before implementation begins:

1. **Have `oauth-oidc-jwt-specialist` and `auth0-specialist` confirm:** What AMR array is issued when the ConnectID path completes? If it is *not* `["connect_id","bank_id"]`, escalate to `solution-architect` for a decision.
2. **Update Decision 4** to explicitly state the ConnectID path's AMR (recommended: `["connect_id","bank_id"]`).
3. **Verify** that the Auth0 Post-Login Action's `onContinuePostLogin` handler issues the correct AMR per completion method (Persona → `["facial_liveness"]`, ConnectID → `["connect_id","bank_id"]`).

---

## References

- **OIDC AMR Registry (RFC 8176):** https://datatracker.ietf.org/doc/html/rfc8176  
  Section 2 defines `amr` as "Authentication Methods References" — the standard claim for recording which methods were used.
- **Slice 2a Design Note:** `docs/slice2a-design-note.md`, Decisions 1, 2, 3, 4
- **Original OSA Compliance Concern:** Raised by human reviewer re: audit defensibility of claim collapsing; this review addresses the specific AMR gap that the original (self-simulated) compliance sign-off did not surface.

