# Slice 2a Auth0 Dashboard Setup: Post-Login Action for 16+ Persona Verification

**Owner:** `auth0-specialist`  
**Scope:** Step-by-step Auth0 Dashboard UI instructions for configuring the Post-Login Action that gates `/community` (Tier 1 — Community Fan Lounge) behind 16+ Persona verification.  
**Related Design:** See `docs/slice2a-design-note.md` (Decisions 2 & 3) for design rationale.

**Status:** Ready for human operator to follow. No CLI commands; all steps are dashboard clicks and form entries.

---

## Overview

This document guides you through configuring Slice 2a's age-verification gate entirely via the Auth0 Dashboard UI. The gate uses a Post-Login Action that:

0. **Only activates when the incoming login request actually asked for Community Lounge access.** This is a genuine conditional/adaptive step-up pattern, not an always-on check: the Action first inspects `event.transaction.requested_scopes` (an array of strings — "the scopes requested (if any) when starting this authentication flow," per Auth0's [Post-Login Event Object reference](https://auth0.com/docs/actions/reference/post-login/post-login-event-object)) for `read:community_lounge`/`write:community_lounge`. If neither is present, the Action does nothing else at all — no `app_metadata` check, no Persona redirect, no claims minted — and the login proceeds exactly as an ordinary login always has. **Corrected 2026-09-22:** the original design triggered on `event.transaction.acr_values` (mirroring Auth0's [Configure Step-up Authentication for Web Apps](https://auth0.com/docs/secure/multi-factor-authentication/step-up-authentication/configure-step-up-authentication-for-web-apps) guide). That guide is written for genuine authentication-strength step-up (e.g. requiring MFA for a sensitive action within the *current* login), which is what `acr_values`/`acr` are specified for per OIDC Core §3.1.2.1/§2 — a live signal about *this* authentication event. "Does this user hold a durable, previously-completed 16+ age-verification fact" is a different, authorization-layer question (does this token get `read:community_lounge`), which OAuth 2.0 already has a standard construct for: `scope` (RFC 6749 §3.3). See `docs/slice2a-design-note.md` Decision 2 for the full analysis (semantic misuse of `acr_values` plus an authentication/authorization layering error) and confirmation that Auth0 does not reserve the `acr_values` *request parameter* itself (only the literal `acr`/`amr` *claim names* are reserved) — this correction is about using the right mechanism, not fixing a technical defect.
1. Only when a Community Lounge scope is present in `event.transaction.requested_scopes`: checks if the logging-in user already holds a `16plus_estimated` claim in their `app_metadata`
2. If missing: redirects them to Persona's hosted facial-liveness inquiry
3. If complete: validates the inquiry via Auth0's back-channel API and writes the claim to `app_metadata`
4. Issues tokens with the correct ACR (`urn:kitsunekollective:au:osa:2021:part4a:16plus:estimated`), AMR (`["facliv"]`), custom claims, and `read:community_lounge` + `write:community_lounge` scopes — only on this conditional path; a plain login never gets these claims minted

The route name is `/community` (confirmed in `storefront/components/SiteHeader.tsx`). **Storefront implementation status: done, not outstanding.** The storefront's `/community` route guard (`storefront/app/community/page.tsx`, `buildStepUpLoginUrl()`) already passes `audience=https://api.kitsunekollective.demo/community-lounge&scope=openid profile read:community_lounge write:community_lounge` to `/auth/login` and carries no `acr_values`. The `@auth0/nextjs-auth0` SDK forwards query params through to Auth0's `/authorize` endpoint as authorization parameters (confirmed in the installed SDK's `handleLogin`, which spreads all query params other than `returnTo`/`challengeMode`/`max_age` straight into `authorizationParameters`), so `audience`/`scope` appear as `event.transaction.requested_scopes` (and the requested audience) in the Action exactly as `acr_values` would previously have appeared as `event.transaction.acr_values`. The storefront's plain "Sign in" link (`storefront/components/AccountDropdown.tsx`) never requests the Community Lounge audience/scope, so ordinary logins remain correctly unaffected. (An earlier revision of this doc described this storefront change as still outstanding; that text is now stale and has been corrected — see `docs/slice2a-design-note.md` Decision 2 for why the trigger mechanism changed.)

---

## Prerequisites

Before you begin, you will need:

- **Auth0 Tenant URL:** e.g., `https://your-tenant.us.auth0.com`
- **Persona API Key:** Retrieved from your Persona dashboard (kept secret, never shared in repos or messages)
- **Persona Template ID:** `PERSONA_16PLUS_TEMPLATE_ID_PLACEHOLDER` (facial-liveness-only inquiry template, confirmed in design note)
- **Auth0 Dashboard access** with permissions to create/edit Actions and manage API Resources
- **Your Auth0 application ID/client ID** for the storefront (e.g., the Next.js client app)

---

## Step 1: Create the `read:community_lounge` and `write:community_lounge` Scopes (API Resource)

These scopes gate access to Lounge endpoints. They must be defined as permissions on an API Resource before tokens can carry them.

### 1.1 Navigate to the API Resource Definition

1. Log in to your **Auth0 Dashboard** (`https://your-tenant.us.auth0.com/dashboard`)
2. In the left sidebar, click **Applications** → **APIs**
3. Click **Create API** (or select an existing API resource if you already have one for Lounge endpoints)
4. If creating a new API:
   - **Name:** `Community Lounge API` (or similar)
   - **Identifier:** `https://api.kitsunekollective.demo/community-lounge` (or your chosen namespace — must match what you use when requesting tokens)
   - **Signing Algorithm:** `RS256` (default is fine)
   - Click **Create**

### 1.2 Add the Scopes

1. Click on the API you just created (or selected)
2. Go to the **Permissions** tab
3. Click **Add Permission**
4. Add the first scope:
   - **Permission (Scope Name):** `read:community_lounge`
   - **Description:** `Read access to Community Lounge`
   - Click **Add Permission**
5. Repeat to add the second scope:
   - **Permission (Scope Name):** `write:community_lounge`
   - **Description:** `Write/post access to Community Lounge`
   - Click **Add Permission**

**Result:** Both scopes now exist and can be requested in the authorization flow and included in access tokens.

---

## Step 2: Create the Post-Login Action in the Dashboard

### 2.1 Navigate to Actions Library

1. In the left sidebar, click **Actions** → **Library** (or **Flows** depending on your Auth0 version)
2. You should see a list of existing Actions, or an empty state if this is your first Action
3. Click **Build Custom** (or **New Action** if available)

### 2.2 Configure the Action

A form appears asking you to set up the new Action:

1. **Action Name:** `Persona 16+ Verification Gate`
2. **Trigger:** Select **Login / Post Login** (the `post-login` trigger fires after user authentication but before token issuance)
3. Click **Create** (or **Next**) to proceed to the code editor

### 2.3 Add Secrets

Once the code editor opens, you'll see the Action's configuration panel. Add the following two secrets:

**Secret 1: PERSONA_API_KEY**

1. In the left sidebar, look for a **Secrets** section or a **Key icon**
2. Click **Add Secret** (or the **Secrets** tab)
3. A form appears:
   - **Secret name:** `PERSONA_API_KEY`
   - **Secret value:** *Paste your Persona API key here* (format: `persona_sandbox_...` or `persona_production_...`)
   - Click **Create** or **Save**

**Secret 2: AUTH0_DOMAIN**

1. Click **Add Secret** again
2. A form appears:
   - **Secret name:** `AUTH0_DOMAIN`
   - **Secret value:** *Your Auth0 domain* (e.g., `your-tenant.us.auth0.com` — do NOT include `https://`)
   - Click **Create** or **Save**

**Secret 3: PERSONA_TEMPLATE_ID**

1. Click **Add Secret** again
2. A form appears:
   - **Secret name:** `PERSONA_TEMPLATE_ID`
   - **Secret value:** `PERSONA_16PLUS_TEMPLATE_ID_PLACEHOLDER` (the facial-liveness-only inquiry template — see Decision 3)
   - Click **Create** or **Save**

This value isn't sensitive on its own, but Auth0 Actions have no separate non-secret "configuration" concept — **Secrets are the only externalized-value mechanism an Action has** (confirmed against Auth0's [Actions Secrets docs](https://auth0.com/docs/customize/actions/explore-triggers-and-versions/manage-secrets); the alternative, an [Action Module](https://auth0.com/docs/customize/actions/modules), is a heavier separate artifact not warranted here — see Decision 2's "Code structure" note). Using a Secret for the template ID means switching Persona templates (e.g. to a different inquiry flow, or a Slice 3 18+ template) is a dashboard edit, not a code redeploy.

**Important:** Once saved, Auth0 will never reveal these secrets' plaintext values again. If you need to update one, you can only replace it, not retrieve it.

### 2.4 Paste the Action Code

1. In the code editor, you should see a template or blank area for JavaScript code
2. Clear any template code and paste the following code block:

```javascript
/**
 * Auth0 Post-Login Action: Persona 16+ Verification Gate
 * Slice 2a — Community Fan Lounge step-up verification
 *
 * *** THIS IS CONDITIONAL/ADAPTIVE STEP-UP, NOT AN ALWAYS-ON CHECK. ***
 * This Action must NOT evaluate app_metadata or redirect to Persona on
 * every login. It only activates when the specific incoming login
 * request asked for Community Lounge access, signalled by
 * `event.transaction.requested_scopes` (an array of strings — "the scopes
 * requested (if any) when starting this authentication flow," per Auth0's
 * Post-Login Event Object reference:
 * https://auth0.com/docs/actions/reference/post-login/post-login-event-object).
 * A plain "Sign in" login (no Community Lounge scope requested) must fall
 * through this Action untouched: no app_metadata read, no Persona redirect,
 * no OSA claims minted.
 *
 * CORRECTED 2026-09-22: this Action originally triggered on
 * `event.transaction.acr_values` (mirroring Auth0's generic MFA step-up
 * guide: https://auth0.com/docs/secure/multi-factor-authentication/step-up-authentication/configure-step-up-authentication-for-web-apps).
 * That was a semantic misuse: `acr_values`/`acr` are OIDC authentication-
 * context constructs (OIDC Core §3.1.2.1/§2 — https://openid.net/specs/openid-connect-core-1_0.html)
 * describing how strongly the user authenticated in THIS login event, not a
 * durable prior fact. "Does this user hold a durable 16+ age-verification
 * record" is an AUTHORIZATION question (does this token get
 * `read:community_lounge`), which is exactly what OAuth 2.0 `scope` is for
 * (RFC 6749 §3.3 — https://www.rfc-editor.org/rfc/rfc6749#section-3.3).
 * See docs/slice2a-design-note.md Decision 2 for the full analysis. Auth0
 * does not reserve the `acr_values` request parameter itself (only the
 * literal `acr`/`amr` claim names on the output token are reserved) — this
 * change is about correctness of mechanism, not fixing a technical defect.
 *
 * Flow:
 * 0. onExecutePostLogin: check event.transaction.requested_scopes for
 *    `read:community_lounge`/`write:community_lounge`. If absent, return
 *    immediately — ordinary login, do nothing.
 * 1. Only if present: check app_metadata for 16plus_estimated claim
 *    - If present: mint the namespaced OSA claims onto the access token, continue to token issuance
 *    - If missing: redirect to Persona hosted UI for facial liveness check
 * 2. onContinuePostLogin: Validate the inquiry via Persona API
 *    - If successful: write to app_metadata, mint the namespaced OSA claims, allow token issuance
 *    - If failed: redirect to /statutory-restriction page
 *
 * CODE STRUCTURE (REVISED 2026-09-22 — see docs/slice2a-design-note.md
 * Decision 2 "Code structure" for the full comparison): this is a single
 * Action (one file, bound once to the Post-Login flow) containing both
 * onExecutePostLogin and onContinuePostLogin — Auth0 does not run these as
 * two separate Actions. Auth0's shared/importable code unit is a distinct
 * feature called an "Action Module" (https://auth0.com/docs/customize/actions/modules),
 * a separately-versioned artifact consumed via `require('actions:module-name')`.
 * This project deliberately does NOT use a Module, and — corrected from an
 * earlier recommendation — also does NOT split Slice 3's future 18+/Vault
 * gate into a second, separate Action. Instead, this ONE Action is written
 * tier-parameterized from the start: a TIERS config object (see below) holds
 * the per-tier values (scope strings, ACR URN, AMR, app_metadata field name,
 * Persona template secret name, audience), and the shared logic — the
 * requested-scopes gate check, the app_metadata check pattern, the Persona
 * redirect URL construction, the inquiry validation shape, and the claim-
 * minting shape — is written ONCE as internal functions that take a `tier`
 * config argument. Slice 3 adds a second entry to TIERS and a second
 * scope-check branch; it does not add a second Action file, and no Module is
 * needed because there is only ever one consumer (this file) of the shared
 * functions. Rationale: two Actions (even sharing a Module) means
 * maintaining two bindings/ordering in the Post-Login Flow editor plus a
 * third versioned artifact (the Module itself, with its own secrets/deploy
 * lifecycle) — real overhead this demo-scale project doesn't need when the
 * actual difference between tiers is a handful of parameter values, not
 * divergent logic.
 *
 * CLAIM PLACEMENT: `acr` and `amr` are Auth0-RESERVED claim names — calling
 * api.idToken.setCustomClaim('acr'/'amr', ...) or api.accessToken.setCustomClaim('acr'/'amr', ...)
 * silently no-ops (Auth0 drops the write, no error). This code therefore never sets a literal
 * `acr` or `amr` claim; the ACR/AMR-equivalent data is carried entirely under namespaced custom
 * claims. It is also set on the ACCESS TOKEN only (api.accessToken.setCustomClaim), not the ID
 * token — per docs/slice2a-design-note.md Decision 6 / docs/solutionArchitecture.md Principle 8,
 * this project defines resource-server/audience boundaries from Slice 2a onward and carries all
 * authorization/assurance data on the per-audience access token.
 *
 * IMPORTANT: This code uses current Persona API details verified against
 * https://docs.withpersona.com as of 2026-09-16 (see docs/slice2a-persona-flow-confirmation.md).
 * Query parameters and endpoints are hyphenated (e.g., inquiry-template-id, not template_id).
 */

// TIER CONFIG — the single point of tier-specific data. Slice 2a activates
// only the '16plus' entry; Slice 3 adds an '18plus' (Vault) entry here and
// nothing else needs to change structurally. Everything below this object
// is written generically against `tier`, never against a hardcoded ACR/scope
// string, specifically so Slice 3 is a data change, not a restructure.
const TIERS = {
  '16plus': {
    scopes: ['read:community_lounge', 'write:community_lounge'],
    acrUrn: 'urn:kitsunekollective:au:osa:2021:part4a:16plus:estimated',
    amr: ['facliv'],
    appMetadataField: '16plus_estimated',
    appMetadataInquiryIdField: '16plus_estimated_inquiry_id',
    appMetadataDateField: '16plus_estimated_date',
    appMetadataMethodField: '16plus_estimated_method',
    verificationMethod: 'persona_facial',
    trustFramework: 'au_osa_2021_part4a',
    personaTemplateIdSecretName: 'PERSONA_TEMPLATE_ID', // Slice 3 will add e.g. PERSONA_TEMPLATE_ID_18PLUS
    personaVerificationType: 'verification/selfie'
  }
  // '18plus': { ... } — added in Slice 3 (Vault gate). Same shape, different
  // values: scopes: ['access:collectors_vault'], acrUrn: '...:part9:18plus:verified',
  // appMetadataField: '18plus_verified', personaTemplateIdSecretName:
  // 'PERSONA_TEMPLATE_ID_18PLUS', etc. No other code in this file changes.
};

// Given this login's requested_scopes, find which tier (if any) was asked
// for. Returns the tier key ('16plus', '18plus', ...) or null. This is the
// ONE place that inspects event.transaction.requested_scopes — both
// onExecutePostLogin and onContinuePostLogin call it, rather than repeating
// the same array-includes check per tier.
function findRequestedTier(event) {
  const requestedScopes = (event.transaction && event.transaction.requested_scopes) || [];
  return Object.keys(TIERS).find((tierKey) =>
    TIERS[tierKey].scopes.some((s) => requestedScopes.includes(s))
  ) || null;
}

// Mints the four namespaced OSA claims onto the access token for the given
// tier, from the durable app_metadata record. Called from both the "already
// verified" path (onExecutePostLogin) and the "just verified" path
// (onContinuePostLogin) so every token issued after this point carries the
// same claim shape, for whichever tier was requested.
function setOsaAccessTokenClaims(api, tier, appMetadata) {
  const cfg = TIERS[tier];
  const verified = !!(appMetadata && appMetadata[cfg.appMetadataField]);

  api.accessToken.setCustomClaim('https://claims.kitsunekollective.demo/osa/acr', cfg.acrUrn);
  api.accessToken.setCustomClaim('https://claims.kitsunekollective.demo/osa/amr', cfg.amr);
  api.accessToken.setCustomClaim('https://claims.kitsunekollective.demo/osa/claims', {
    '16plus_estimated': !!(appMetadata && appMetadata['16plus_estimated']),
    '16plus_verified': !!(appMetadata && appMetadata['16plus_verified']),
    '18plus_verified': !!(appMetadata && appMetadata['18plus_verified'])
  });
  api.accessToken.setCustomClaim('https://claims.kitsunekollective.demo/osa/verification', {
    [cfg.appMetadataField]: verified ? {
      trust_framework: cfg.trustFramework,
      time: appMetadata[cfg.appMetadataDateField],
      method: appMetadata[cfg.appMetadataMethodField] || cfg.verificationMethod,
      provider: 'persona'
    } : undefined
  });
}

// Builds the Persona hosted-UI redirect URL for the given tier. Shared
// verbatim across tiers — only the template-id secret differs.
function buildPersonaRedirectUrl(event, tier) {
  const cfg = TIERS[tier];
  const personaTemplateId = event.secrets[cfg.personaTemplateIdSecretName];
  const personaHostedUrl = 'https://inquiry.withpersona.com/verify';
  const auth0Domain = event.secrets.AUTH0_DOMAIN; // e.g., your-tenant.us.auth0.com
  const redirectUri = `https://${auth0Domain}/continue?state=${event.state}`;

  // IMPORTANT: Parameters are hyphenated (inquiry-template-id, reference-id, redirect-uri)
  return personaHostedUrl + '?' +
    `inquiry-template-id=${encodeURIComponent(personaTemplateId)}&` +
    `reference-id=${encodeURIComponent(event.user.user_id)}&` +
    `redirect-uri=${encodeURIComponent(redirectUri)}`;
}

exports.onExecutePostLogin = async (event, api) => {
  // *** STEP-UP GATE — must run first. ***
  // event.transaction.requested_scopes is an array of strings: "the scopes
  // requested (if any) when starting this authentication flow" (Auth0
  // Post-Login Event Object reference). If this specific login did not
  // request ANY tier's scope, this Action must do NOTHING ELSE: no
  // app_metadata check, no Persona redirect, no claims minted. This is what
  // makes it step-up rather than always-on verification for every login
  // (e.g. a user just browsing/buying via the plain "Sign in" link, which
  // never requests these scopes, must be completely unaffected by this
  // Action).
  const tier = findRequestedTier(event);

  if (!tier) {
    // Ordinary login — no tier's access was requested for this transaction.
    // Return immediately without touching app_metadata or minting any
    // namespaced claims.
    return;
  }

  const cfg = TIERS[tier];

  // Check if user already holds this tier's claim
  if (event.user.app_metadata && event.user.app_metadata[cfg.appMetadataField]) {
    // User already verified for this tier; mint the namespaced access-token claims and proceed
    console.log(`User already holds ${cfg.appMetadataField} claim`);
    setOsaAccessTokenClaims(api, tier, event.user.app_metadata);
    return;
  }

  // User requested this tier's step-up but is missing the claim; check if we can redirect
  if (!api.redirect.canRedirect()) {
    api.access.deny('Age verification required but redirect is not available');
    return;
  }

  // Redirect to Persona hosted UI for this tier's inquiry.
  // IMPORTANT: Use inquiry.withpersona.com (not inquire)
  // Template ID lives in a per-tier Secret, not a literal, so switching
  // Persona templates is a dashboard edit, not a code change (see Step 2.3).
  api.redirect.sendUserTo(buildPersonaRedirectUrl(event, tier));
};

exports.onContinuePostLogin = async (event, api) => {
  // This handler resumes after Persona redirects back to Auth0's /continue endpoint.
  // event.transaction.requested_scopes is not documented as guaranteed to
  // persist verbatim across the redirect, so re-derive the tier defensively
  // here too rather than assume it carried over unchanged from onExecutePostLogin.
  const tier = findRequestedTier(event);

  if (!tier) {
    // Defensive: should not happen (onExecutePostLogin only redirects to
    // Persona when a tier was found), but fail safe rather than guess a tier.
    api.redirect.sendUserTo('https://your-domain/statutory-restriction', {
      query: { reason: 'missing_tier_context' }
    });
    return;
  }

  const cfg = TIERS[tier];

  // IMPORTANT: The callback parameter is hyphenated: inquiry-id (not inquiry_id)
  const inquiryId = event.request.query['inquiry-id'];

  if (!inquiryId) {
    // No inquiry-id returned from Persona; redirect to error page
    api.redirect.sendUserTo('https://your-domain/statutory-restriction', {
      query: { reason: 'missing_inquiry_id' }
    });
    return;
  }

  try {
    // Validate the inquiry via back-channel API call to Persona
    // IMPORTANT: Endpoint is api.withpersona.com (not withpersona.com)
    // Include ?include=verifications to get verification type data
    const personaApiKey = event.secrets.PERSONA_API_KEY;
    const personaApiUrl = `https://api.withpersona.com/api/v1/inquiries/${inquiryId}?include=verifications`;

    const response = await fetch(personaApiUrl, {
      method: 'GET',
      headers: {
        'authorization': `Bearer ${personaApiKey}`,
        'Persona-Version': '2023-01-05',
        'accept': 'application/json',
        'content-type': 'application/json'
      }
    });

    if (!response.ok) {
      console.error(`Persona API error: ${response.status}`);
      api.redirect.sendUserTo('https://your-domain/statutory-restriction', {
        query: { reason: 'api_error' }
      });
      return;
    }

    const inquiry = await response.json();
    const inquiryData = inquiry.data; // Persona wraps response in .data field (JSON:API format)

    // Check inquiry status (JSON:API nested structure: data.attributes.status)
    // IMPORTANT: Status is at data.attributes.status (NOT a top-level field)
    if (inquiryData.attributes.status !== 'completed') {
      console.log(`Inquiry ${inquiryId} status: ${inquiryData.attributes.status} (not completed)`);
      api.redirect.sendUserTo('https://your-domain/statutory-restriction', {
        query: { reason: 'verification_not_completed' }
      });
      return;
    }

    // Verify verification type matches this tier's expected check
    // IMPORTANT: Only grant the claim if the expected verification was actually performed
    // Location: data.relationships.verifications[].type (only populated with ?include=verifications)
    const verifications = inquiryData.relationships?.verifications?.data || [];
    const hasExpectedVerification = verifications.some(v => v.type === cfg.personaVerificationType);

    if (!hasExpectedVerification) {
      console.error(`Expected verification type ${cfg.personaVerificationType} not found for inquiry ${inquiryId}`);
      api.redirect.sendUserTo('https://your-domain/statutory-restriction', {
        query: { reason: 'no_selfie_verification' }
      });
      return;
    }

    // Verification succeeded; write to app_metadata (durable source of truth)
    const verifiedAt = new Date().toISOString();
    api.user.setAppMetadata(cfg.appMetadataField, true);
    api.user.setAppMetadata(cfg.appMetadataInquiryIdField, inquiryId);
    api.user.setAppMetadata(cfg.appMetadataDateField, verifiedAt);
    api.user.setAppMetadata(cfg.appMetadataMethodField, cfg.verificationMethod);

    // Mint the namespaced OSA claims onto the access token now that
    // app_metadata reflects the fresh verification. event.user.app_metadata reflects the
    // state at login start, not this write, so pass the merged values explicitly.
    setOsaAccessTokenClaims(api, tier, {
      ...event.user.app_metadata,
      [cfg.appMetadataField]: true,
      [cfg.appMetadataDateField]: verifiedAt,
      [cfg.appMetadataMethodField]: cfg.verificationMethod
    });

    console.log(`Age verification successful for user ${event.user.user_id}; tier ${tier}; inquiry ${inquiryId}`);

  } catch (error) {
    console.error(`Persona validation error: ${error.message}`);
    api.redirect.sendUserTo('https://your-domain/statutory-restriction', {
      query: { reason: 'validation_error' }
    });
  }
};
```

**Important:** Replace `https://your-domain` with your actual storefront domain (e.g., `https://kitsunekollectables.local` or your production URL).

3. After pasting the code, click **Save** or **Deploy**

---

## Step 3: Bind the Action to the Post-Login Flow

### 3.1 Navigate to the Post-Login Flow

1. In the left sidebar, click **Actions** → **Flows** (or navigate to the Login Flow if your Auth0 version uses a different menu)
2. Click on **Login** (the post-login trigger flow)
3. You should see a visual flow diagram with sections for "Custom Post-Login Actions"

### 3.2 Add Your Action to the Flow

1. On the right side, you should see a **Custom Post-Login Actions** section or a list of available Actions
2. Look for **Persona 16+ Verification Gate** (the Action you just created)
3. Drag it into the flow diagram, or click **Add** / **+** next to it to insert it into the flow
4. Position it so it runs **before** the token-issuance step (exact positioning depends on your Auth0 version's UI)
5. Click **Save** or **Apply** to save the flow configuration

**Result:** The Post-Login Action now *runs* for every login (that's how Auth0 Actions work — the Action's code executes on every `post-login` trigger), but its logic only *does* anything for a login that requested a Community Lounge scope. For every other login (e.g. plain "Sign in" from Slice 1/1.5, or browsing/checkout logins that never request `read:community_lounge`/`write:community_lounge`), the Action's first check on `event.transaction.requested_scopes` returns immediately and the login proceeds exactly as it did before this Action existed — no `app_metadata` check, no Persona redirect, no claims minted.

---

## Step 4: Custom Claims (ACR-equivalent, AMR-equivalent, Durable-Record Claims)

**This step is already handled by the Action code pasted in Step 2.4** — the `setOsaAccessTokenClaims()` helper mints all four namespaced claims onto the Community Lounge API **access token** at the end of both `onExecutePostLogin` (already-verified path) and `onContinuePostLogin` (freshly-verified path). There is no separate Action or rule to create for this; nothing further to paste here.

When a user's login requested Community Lounge access (`requested_scopes` included `read:community_lounge`/`write:community_lounge`) and they either already held the claim or successfully verified with Persona, the Community Lounge API access token carries:

- **`https://claims.kitsunekollective.demo/osa/acr`** (string): `urn:kitsunekollective:au:osa:2021:part4a:16plus:estimated`
- **`https://claims.kitsunekollective.demo/osa/amr`** (array of strings): `["facliv"]`
- **`https://claims.kitsunekollective.demo/osa/claims`** (object): `{ "16plus_estimated": true, "16plus_verified": false, "18plus_verified": false }` — the token-level mirror of the three independent `app_metadata` booleans
- **`https://claims.kitsunekollective.demo/osa/verification`** (object): `{ "16plus_estimated": { "trust_framework": "au_osa_2021_part4a", "time": "...", "method": "persona_facial", "provider": "persona" } }` — provenance record, kept separate from the asserted fact above

**Why not literal `acr`/`amr`, and why not the ID token:**
- `acr` and `amr` are Auth0-**reserved** claim names — calling `setCustomClaim('acr', ...)` or `setCustomClaim('amr', ...)` (on either token) silently no-ops; Auth0 drops the write with no error. This is why the namespaced claim names above are used instead, never the literal names.
- All four claims are set via `api.accessToken.setCustomClaim(...)`, **not** `api.idToken.setCustomClaim(...)`. This project carries authorization/assurance data on the per-audience access token from Slice 2a onward (see `docs/slice2a-design-note.md` Decision 6 and `docs/solutionArchitecture.md` Principle 8) — the ID token continues to carry only basic identity (`sub`, profile).

If you ever see `api.idToken.setCustomClaim('acr', ...)` or similar in any Action code (e.g. copied from an older draft of this doc or an AI suggestion), that is the old, incorrect pattern — replace it with the namespaced `api.accessToken.setCustomClaim(...)` calls shown in Step 2.4.

### 4.1 Verify Scopes are Requested

Ensure that when the storefront initiates login, it requests the `read:community_lounge` and `write:community_lounge` scopes:

1. Go to **Applications** → **Applications** in the sidebar
2. Select your storefront application (the Next.js client)
3. Click the **Application URIs** or **Settings** tab
4. Look for **Allowed Callback URLs**, **Allowed Logout URLs**, etc. (these are usually already configured for Slice 1.5)
5. Under **Advanced Settings** (if available), verify that the application is granted the `Community Lounge API` resource permissions
6. If not, you may need to manually grant the scopes via the application's settings or the API's permission assignments

**Note:** Scopes are typically requested in the `auth0.withPageAuthRequired()` call or the Next.js SDK's `getSession()` hook. Confirm with `storefront-engineer` that the `/community` route includes `read:community_lounge` in its scope request.

---

## Step 5: Test the Setup in Your Auth0 Tenant

### 5.1 Test via Auth0's Action Tester (Dashboard)

1. Go back to the **Persona 16+ Verification Gate** Action in **Actions** → **Library**
2. Click **Test** (if available) to run a dry-run of the Action code
3. You should see console output and any errors
4. Test both paths:
   - A user with `app_metadata.16plus_estimated = true` should skip the redirect
   - A user without the claim should trigger a redirect simulation

### 5.2 End-to-End Test via the Storefront

1. Start your storefront locally (`npm run dev` in `storefront/`)
2. Navigate to `/community` (unauthenticated)
3. You should be redirected to Auth0 login
4. Log in with a test user account
5. If this is the user's first login (or they lack the `16plus_estimated` claim):
   - You should be redirected to Persona's hosted UI
   - Complete the facial liveness check in Persona
   - After completion, you should be returned to Auth0's `/continue` endpoint
   - The Action's `onContinuePostLogin` handler runs, validates the inquiry, and writes to `app_metadata`
   - You are redirected back to `/community` with the session now containing the `16plus_estimated` claim
6. On subsequent logins, the redirect to Persona should be skipped (user already holds the claim)

### 5.3 Verify Token Claims

**The OSA claims live on the access token, not the ID token.** After logging in successfully, inspect the **Community Lounge API access token** (e.g., via `https://jwt.io` — paste the access token, not the ID token, in the debugger; the access token is a real JWT because the storefront is requesting it against the `https://api.kitsunekollective.demo/community-lounge` audience, not an opaque token):

1. Verify the access token payload contains:
   - `"https://claims.kitsunekollective.demo/osa/acr": "urn:kitsunekollective:au:osa:2021:part4a:16plus:estimated"`
   - `"https://claims.kitsunekollective.demo/osa/amr": ["facliv"]`
   - `"https://claims.kitsunekollective.demo/osa/claims": { "16plus_estimated": true, "16plus_verified": false, "18plus_verified": false }`
   - `"https://claims.kitsunekollective.demo/osa/verification": { "16plus_estimated": { "trust_framework": "au_osa_2021_part4a", "time": "...", "method": "persona_facial", "provider": "persona" } }`
   - `"scope": "read:community_lounge write:community_lounge"` (plus any others)
2. Confirm the ID token does **not** carry any of the above — it should contain only basic identity (`sub`, profile). If it does, the Action is still calling `api.idToken.setCustomClaim(...)` somewhere and needs correcting to `api.accessToken.setCustomClaim(...)`.
3. There is no literal `acr` or `amr` claim on either token — Auth0 reserves those names and silently drops any attempt to set them; only the namespaced claims above exist.

**Caveat:** this is a live-dashboard-testing step, not something confirmed against a real running tenant in this session — verify against an actual issued token during Slice 2a-ii implementation rather than assuming the shape above is exactly what Auth0 returns byte-for-byte.

---

## Step 6: Implement the `/statutory-restriction` Error Page (Storefront)

This is a **storefront-engineer** task, but documented here for context. When a user fails age verification, the Action redirects to `/statutory-restriction` with a `reason` query parameter.

The storefront should implement a page at `/statutory-restriction` that:

1. Displays a plain-language explanation of the Online Safety Act requirement
2. Offers options to:
   - Return to the public Tier 0 (e.g., `/catalog`)
   - Retry verification (navigate back to `/community` to trigger another Persona check)
3. Logs the failure reason for operational transparency (but does not expose the user's personal data)

Example error reasons from the Action code:
- `missing_inquiry_id`: Persona did not return an inquiry-id parameter
- `api_error`: Persona API call failed
- `verification_not_completed`: Inquiry status is not "completed"
- `no_selfie_verification`: Facial liveness (`verification/selfie`) was not performed
- `validation_error`: Unexpected error during back-channel validation

---

## Troubleshooting

### Issue: User is stuck in a redirect loop to Persona

**Possible causes:**
- The `onContinuePostLogin` handler is not running (Action is not bound to the flow, or version is not deployed)
- The Action code is reading `event.request.query.inquiry_id` (underscore) instead of `event.request.query['inquiry-id']` (hyphenated)
- The inquiry is not being validated correctly (check Persona API key is correct)
- The `/continue` endpoint is not recognized by Auth0

**Solution:**
1. Verify the Action is deployed and bound to the Post-Login flow
2. Check Auth0 Action logs for errors (Actions have a **Logs** tab in the dashboard)
3. **Critical:** Ensure the code reads `event.request.query['inquiry-id']` (hyphenated), NOT `inquiry_id`
4. Confirm `PERSONA_API_KEY` and `AUTH0_DOMAIN` secrets are set and accessible
5. Check Persona API response (add logging in the `onContinuePostLogin` handler)

### Issue: Persona API returns 404 Not Found

**Possible causes:**
- The endpoint URL is wrong: using `https://withpersona.com` instead of `https://api.withpersona.com`
- The inquiry ID is malformed or missing the `?include=verifications` query parameter

**Solution:**
1. Verify the back-channel endpoint is `https://api.withpersona.com/api/v1/inquiries/{id}?include=verifications`
2. Confirm the inquiry ID is extracted correctly from `event.request.query['inquiry-id']` (hyphenated)
3. Check Auth0 Action logs to see what URL is being called

### Issue: Persona API returns 400 Bad Request

**Possible causes:**
- Missing required headers: `Persona-Version: 2023-01-05` and `content-type: application/json`
- Authorization header is malformed

**Solution:**
1. Verify all required headers are included:
   - `authorization: Bearer {PERSONA_API_KEY}`
   - `Persona-Version: 2023-01-05`
   - `accept: application/json`
   - `content-type: application/json`
2. Ensure the API key format is `persona_sandbox_...` or `persona_production_...` (and matches your Persona environment)

### Issue: User is immediately redirected to `/statutory-restriction` with `reason=no_selfie_verification`

**Possible causes:**
- The back-channel call is missing `?include=verifications` query parameter, so verification data is not populated
- The verification type is not `verification/selfie` (e.g., user completed a different verification type)

**Solution:**
1. **Critical:** Ensure the Persona API URL includes `?include=verifications`: `https://api.withpersona.com/api/v1/inquiries/{id}?include=verifications`
2. Check Persona's dashboard for the inquiry to confirm what verification type was actually completed
3. Add logging in `onContinuePostLogin`: `console.log('Verifications:', verifications.map(v => v.type))`

### Issue: Access token does not include the namespaced OSA claims

**Possible causes:**
- The `setOsaAccessTokenClaims()` call is missing from one of the two code paths (`onExecutePostLogin`'s already-verified branch, or `onContinuePostLogin`'s freshly-verified branch) — both must call it with the same `tier` returned by `findRequestedTier(event)`
- You're inspecting the **ID token** instead of the **access token** — the claims are set via `api.accessToken.setCustomClaim(...)` only, and will never appear on the ID token
- You're inspecting a claim using the literal name `acr`/`amr` instead of the namespaced `https://claims.kitsunekollective.demo/osa/acr` / `.../osa/amr` — `acr`/`amr` are Auth0-reserved and are never set literally, so looking for them by that name will always come back empty
- The storefront is not requesting an access token for the `https://api.kitsunekollective.demo/community-lounge` audience (without an `audience` parameter, Auth0 may return an opaque access token with no claims at all, or a token for the wrong resource)
- The application is not requesting the correct scopes
- **The login that produced this token never requested Community Lounge access at all** — i.e. `read:community_lounge`/`write:community_lounge` was not part of the `/authorize` request's `scope` for this specific login, so the Action's step-up gate (see Step 2.4's `onExecutePostLogin`) correctly returned early without minting any claims. This is expected/correct behavior for a plain login, not a bug — only a login that requested those scopes should carry these claims.

**Solution:**
1. First confirm this token came from a login that actually requested step-up — check the `/authorize` request (or the `/community` route guard's redirect URL) for `scope=...read:community_lounge write:community_lounge...` and `audience=https://api.kitsunekollective.demo/community-lounge`. If absent, the missing claims are correct, not a bug.
2. Verify both `setOsaAccessTokenClaims(api, ...)` calls are present in the Action code (Step 2.4), downstream of the `requested_scopes` gate
3. Check the **access token** payload (not the ID token) at `https://jwt.io`, and look for the namespaced claim names, not `acr`/`amr`
4. Confirm the storefront requests the access token with `audience: 'https://api.kitsunekollective.demo/community-lounge'` so a real signed JWT (not an opaque token) is issued
5. Confirm the storefront is using the Next.js Auth0 SDK correctly and not stripping claims

### Issue: Persona API returns 401 Unauthorized

**Possible cause:**
- The `PERSONA_API_KEY` secret is incorrect, has been revoked, or the environment (Sandbox vs. Production) is mismatched

**Solution:**
1. Go to your Persona dashboard and verify the API key is still active
2. Confirm the key starts with `persona_sandbox_` (for Sandbox/dev) or `persona_production_` (for production)
3. Update the `PERSONA_API_KEY` secret in the Action (Actions > Persona 16+ Verification Gate > Secrets tab, click **Edit** next to the secret and paste the new key)

### Issue: Inquiry status check fails (`data.attributes.status` is undefined)

**Possible cause:**
- The Persona API response structure is not JSON:API format, or the response is malformed

**Solution:**
1. Add logging in `onContinuePostLogin` to inspect the full response: `console.log(JSON.stringify(inquiry, null, 2))`
2. Verify the response structure matches JSON:API with `data.attributes.status` (not a top-level `status` field)
3. Check Persona's API documentation to ensure you're using the correct endpoint version

### Issue: User gets redirected to `/statutory-restriction` unexpectedly

**Possible causes:**
- Persona verification failed (user did not pass the facial liveness check)
- The inquiry status is not "completed" (e.g., user abandoned the inquiry)
- Network error during back-channel API call

**Solution:**
1. Check Persona's dashboard to see if the inquiry was marked as "failed", "abandoned", or "expired"
2. Verify the template ID in the Action code matches `PERSONA_16PLUS_TEMPLATE_ID_PLACEHOLDER`
3. Add logging in `onContinuePostLogin` to capture error details: `console.error('Inquiry status:', inquiryData.attributes.status)`
4. Check Auth0 Action logs for full stack traces

---

## Next Steps After Dashboard Setup

Once this dashboard configuration is complete:

1. **Storefront engineer** implements the `/community` route guard and `/statutory-restriction` error page
2. **Testing** verifies the full flow end-to-end: unauthenticated → login → Persona verification → token with claims → access to `/community`
3. **Documentation** is updated with any operational procedures (e.g., how to revoke or re-issue age verification)

---

## Important: Persona Allowed Domains Configuration

Before testing the flow, you **must** configure Persona to allow redirects back to your Auth0 domain:

1. Log in to your **Persona Dashboard**
2. Navigate to the **Allowed domains** setting (exact location may vary; this has been confirmed in the Persona dashboard as the control point for approving redirect destinations)
3. Add your Auth0 domain: `{YOUR_AUTH0_DOMAIN}` (e.g., `your-tenant.us.auth0.com` — domain only, without `https://` or path)
4. Save

**Note on domain-level vs. URI-level allowlisting:** Persona's "Allowed domains" setting works at the domain level, which means it approves any redirect to that domain (including `/continue` and other paths). This is functionally equivalent to (or broader than) a full-URI allowlist for this integration, since Auth0's `/continue` endpoint is on your primary Auth0 domain. If Persona's documentation or dashboard reveals any additional URI-level configuration that is separate from "Allowed domains," please refer to that as well.

Without this approval, Persona will reject redirects back to Auth0, and users will see an error.

---

## References

- **Slice 2a Design Note:** `docs/slice2a-design-note.md` — Decision 2 (Post-Login Action mechanism), Decision 3 (Persona role)
- **Slice 2a Persona Flow Confirmation:** `docs/slice2a-persona-flow-confirmation.md` — Verified API details, endpoint paths, query parameters, headers
- **Auth0 Actions Documentation:**
  - [Redirect with Actions](https://auth0.com/docs/customize/actions/redirect-with-actions)
  - [Post-Login Trigger](https://auth0.com/docs/customize/actions/explore-triggers/post-login)
  - [API Object Reference](https://auth0.com/docs/actions/reference/post-login/post-login-api-object)
  - [Event Object Reference](https://auth0.com/docs/actions/reference/post-login/post-login-event-object)
  - [Write Your First Action](https://auth0.com/docs/customize/actions/write-your-first-action)
- **Persona API Documentation:** `https://docs.withpersona.com` (hosted flow, inquiries API, redirect parameters)
- **Persona Verification Details:** `docs/slice2a-persona-verification.md`
- **Solution Architecture:** `docs/solutionArchitecture.md` (Principle 6: `returnTo` convention)

---

**Document Status:** Ready for operator use. This is a human-performed configuration task; no agent automation is involved in dashboard setup itself. See `docs/slice2a-design-note.md` "Implications for Slice 2a-ii Implementation" for related tasks assigned to other agents.
