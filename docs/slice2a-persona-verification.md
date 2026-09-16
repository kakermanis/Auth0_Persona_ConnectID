# Slice 2a: Persona API Verification Review

**Owner:** persona-specialist  
**Scope:** Verified Persona API facts for Slice 2a's AMR mapping assumptions against current documentation  
**Date:** 2026-09-16  
**Status:** FINDINGS COMPLETE — Two Critical Corrections Required  

---

## Executive Summary

This document verifies the assumed AMR mappings in `docs/slice2a-design-note.md` (Decisions 1, 3, 4) against Persona's current API documentation at `docs.withpersona.com`. 

**Key Finding:** One assumption is CONFIRMED, one is UNCONFIRMED with important caveats, and one assumption about ConnectID's involvement requires immediate revision.

---

## Assumption 1: Facial-Liveness-Only Inquiry → AMR `["facial_liveness"]`

**Status:** PARTIALLY CONFIRMED — Requires correction to terminology

### What the Design Assumes
Decision 3 assumes a "facial-liveness-only inquiry template" exists and produces an AMR value of `["facial_liveness"]`.

### What Persona's Actual API Contains

**Verification Type:** Persona calls facial liveness checks **`verification/selfie`**, not `facial_liveness`. Per `https://docs.withpersona.com/verification-types.md`:

> "Selfie — `verification/selfie`... the user records a video of their face in real-time," and Persona checks liveness.

**Inquiry Response Structure:** When a user completes an inquiry, the API response (from `GET /api/v1/inquiries/{id}`) does NOT contain an `amr` field directly. Instead, per `https://docs.withpersona.com/api-reference/inquiries/retrieve-an-inquiry.md`:

- The Inquiry object's `attributes` contains status, fields, timestamps, but **no authentication method indicators**.
- The Inquiry object's **`relationships.verifications`** is a list of completed verification records, each with an `id` and **`type` field** (e.g., `verification/selfie`, `verification/government-id`).
- To see verification details, you must include related objects: `?include=verifications`.

**Example Inquiry Response Structure (incomplete without includes):**
```json
{
  "data": {
    "id": "inq_abc123",
    "type": "inquiry",
    "attributes": {
      "status": "completed",
      "created-at": "...",
      "completed-at": "..."
    },
    "relationships": {
      "verifications": {
        "data": [
          { "id": "ver_123", "type": "verification/selfie" }
        ]
      }
    }
  }
}
```

### Implication for AMR Mapping

**CONFIRMED (with correction):** A facial-liveness-only inquiry does produce a verifiable record, but:

1. **Persona's API does not return an `amr` claim directly.** The Auth0 Post-Login Action must construct the AMR array *from* the inquiry's verification types.
2. **The correct mapping is:** When `relationships.verifications[].type === "verification/selfie"`, the Post-Login Action should issue **`amr=["facial_liveness"]`** in the token. The string `"facial_liveness"` is a valid OIDC AMR value (per RFC 8176), but it comes from *your* implementation logic, not from Persona's API response.
3. **Verification method is determinable:** By checking the `type` field in the verifications array, the Post-Login Action can reliably determine whether a selfie check was performed and construct the correct AMR array.

**Recommendation:** Update Decision 3 to clarify that:
- The Inquiry API relationship `relationships.verifications[].type` will contain `"verification/selfie"` for facial liveness checks
- The Post-Login Action must read this field and map it to `amr=["facial_liveness"]` when constructing the token
- This mapping is deterministic and audit-traceable

---

## Assumption 2: ConnectID Mediation via Persona

**Status:** UNCONFIRMED — Persona Does Not Natively Integrate with ConnectID

### What the Design Assumes

Decision 4 assumes:
> "The Back-channel validation (ConnectID path): Similar to Persona — the Post-Login Action receives a callback from ConnectID (via Persona's webhook if Persona mediates ConnectID; confirm with `connectid-specialist`)"

The phrase "if Persona mediates ConnectID" signals this was uncertain, but the overall framing implies Persona hosting both verification options (Persona + ConnectID) in a unified UI.

### What Persona's Actual API Contains

**ConnectID Search Result:** A comprehensive search of Persona's current documentation at `https://docs.withpersona.com` for any mentions of:
- "ConnectID"
- "Bank verification" 
- "Australian Digital ID"
- "Bank ID"
- Third-party integrations beyond their built-in verification types

**Result:** ZERO mentions. ConnectID does not appear anywhere in:
- Verification types (`verification/government-id`, `verification/selfie`, `verification/document`, `verification/phone-number`, database verification types)
- Inquiry templates
- Integration guides
- Coverage maps
- Database verifications

**Conclusion:** Persona does not natively integrate with or mediate ConnectID. ConnectID is not a built-in verification method within Persona's product.

### Implication for Design

**UNCONFIRMED — Major Assumption Violation:**

Decision 4's framing assumes the Auth0 Post-Login Action can redirect users to a Persona-hosted UI showing two buttons: "Verify with Facial Estimation" (Persona) and "Verify with Bank ID" (ConnectID), with Persona mediating the ConnectID flow.

**This is not how Persona works.** Persona only hosts Persona verification types; it does not host third-party identity providers like ConnectID.

**The actual integration path requires either:**

1. **Direct ConnectID Integration:** The Auth0 Post-Login Action redirects to a custom UI (not Persona's) that presents both Persona (via Persona's Hosted UI redirect) and ConnectID (via direct ConnectID connector) as equal options. The Post-Login Action handles callbacks from both separately.

2. **Sequential / Independent Flows:** Users are presented with a choice, then redirected to either Persona or ConnectID independently (not simultaneously hosted by Persona).

**This is a critical design decision that must be confirmed with `connectid-specialist` before Slice 2a-ii implementation.**

---

## Findings: AMR Mapping for Both Paths

### Facial-Liveness Path (Persona)

**AMR Value:** `["facial_liveness"]` ✓ CONFIRMED

**How to construct it:**
1. Auth0 Post-Login Action redirects user to Persona's Hosted UI with a template ID (e.g., `template_id=...`)
2. Persona returns an inquiry with `status: completed`
3. Post-Login Action calls `GET /api/v1/inquiries/{inquiry_id}?include=verifications`
4. Checks that `relationships.verifications[].type === "verification/selfie"`
5. Issues token with `amr=["facial_liveness"]`

**Source:** `https://docs.withpersona.com/verification-types.md` (confirms `verification/selfie` exists)

---

### ConnectID Path

**AMR Value:** `["connect_id","bank_id"]` — CANNOT CONFIRM

**Why:** Persona does not natively mediate ConnectID. The design assumption is unverified.

**What to do next:**
1. **`connectid-specialist` must clarify:** Does ConnectID integrate directly with Auth0, or is there a Persona-managed ConnectID endpoint?
2. **`auth0-specialist` must confirm:** What is the actual Post-Login Action flow for ConnectID callback handling if it's not mediated by Persona?
3. **`solution-architect` must decide:** Does Slice 2a proceed with ConnectID at all if Persona doesn't mediate it (affecting the UI/UX story in Decision 4), or does it proceed with a different integration pattern?

**Current State of Decision 4:** BLOCKED on ConnectID integration clarification. The design's assumption that Persona hosts both options is incorrect.

---

## Corrections Required Before Slice 2a-ii Implementation

### 1. Decision 3 (Persona's Role)
**Action:** Clarify that:
- Template selection still needed from Persona docs (not yet fetched; likely a `itmpl_*` ID for selfie-only inquiry)
- Inquiry verification type will be `verification/selfie`
- Post-Login Action must map `verification/selfie` → `amr=["facial_liveness"]`
- Verification method is determinable from API response (not invented)

### 2. Decision 4 (ConnectID's Role)
**Action:** ESCALATE to `connectid-specialist` and `solution-architect`:
- Persona does not host ConnectID
- Current design assumption ("Persona-hosted selection UI showing two equal buttons") is unverified
- Requires decision on actual integration pattern before proceeding

### 3. Open Items Summary
- **Persona template ID for facial-selfie inquiry:** Still TBD (likely `itmpl_*` ID from Persona's template configuration)
- **ConnectID integration pattern:** TBD (direct Auth0 integration? separate hosted UI? Post-Login Action handling?)
- **ConnectID's actual AMR values and format:** TBD (assumed `["connect_id","bank_id"]` but requires ConnectID docs confirmation)

---

## References

- **Persona Verification Types:** `https://docs.withpersona.com/verification-types.md`
- **Persona Inquiry API (Retrieve):** `https://docs.withpersona.com/api-reference/inquiries/retrieve-an-inquiry.md`
- **Related Design Documents:**
  - `docs/slice2a-design-note.md` (Decisions 1, 3, 4)
  - `docs/slice2a-connectid-claim-review.md` (OSA compliance review)

---

## Recommendation

**Slice 2a-ii implementation should be gated on:**
1. `persona-specialist` confirming the exact template ID for facial-liveness inquiry from Persona's template documentation
2. `connectid-specialist` and `solution-architect` resolving the ConnectID integration pattern (since Persona does not mediate it)
3. `auth0-specialist` confirming the Post-Login Action's callback handling for whichever ConnectID integration pattern is chosen

Once these are resolved, the AMR mapping for both paths can be finalized and implemented.

