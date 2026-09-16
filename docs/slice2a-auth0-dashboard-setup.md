# Slice 2a Auth0 Dashboard Setup: Post-Login Action for 16+ Persona Verification

**Owner:** `auth0-specialist`  
**Scope:** Step-by-step Auth0 Dashboard UI instructions for configuring the Post-Login Action that gates `/community` (Tier 1 — Community Fan Lounge) behind 16+ Persona verification.  
**Related Design:** See `docs/slice2a-design-note.md` (Decisions 2 & 3) for design rationale.

**Status:** Ready for human operator to follow. No CLI commands; all steps are dashboard clicks and form entries.

---

## Overview

This document guides you through configuring Slice 2a's age-verification gate entirely via the Auth0 Dashboard UI. The gate uses a Post-Login Action that:

1. Checks if the logging-in user already holds a `16plus_estimated` claim in their `app_metadata`
2. If missing: redirects them to Persona's hosted facial-liveness inquiry
3. If complete: validates the inquiry via Auth0's back-channel API and writes the claim to `app_metadata`
4. Issues tokens with the correct ACR (`urn:kitsunekollective:auth:osa:16plus:estimated`), AMR (`["facliv"]`), custom claims, and `read:community_lounge` + `write:community_lounge` scopes

The route name is `/community` (confirmed in `storefront/components/SiteHeader.tsx`).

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

**Important:** Once saved, Auth0 will never reveal these secrets' plaintext values again. If you need to update one, you can only replace it, not retrieve it.

### 2.4 Paste the Action Code

1. In the code editor, you should see a template or blank area for JavaScript code
2. Clear any template code and paste the following code block:

```javascript
/**
 * Auth0 Post-Login Action: Persona 16+ Verification Gate
 * Slice 2a — Community Fan Lounge step-up verification
 * 
 * Flow:
 * 1. onExecutePostLogin: Check app_metadata for 16plus_estimated claim
 *    - If present: continue to token issuance
 *    - If missing: redirect to Persona hosted UI for facial liveness check
 * 2. onContinuePostLogin: Validate the inquiry via Persona API
 *    - If successful: write to app_metadata, allow token issuance
 *    - If failed: redirect to /statutory-restriction page
 * 
 * IMPORTANT: This code uses current Persona API details verified against
 * https://docs.withpersona.com as of 2026-09-16 (see docs/slice2a-persona-flow-confirmation.md).
 * Query parameters and endpoints are hyphenated (e.g., inquiry-template-id, not template_id).
 */

exports.onExecutePostLogin = async (event, api) => {
  // Check if user already holds the 16+ estimated claim
  if (event.user.app_metadata && event.user.app_metadata['16plus_estimated']) {
    // User already verified; proceed to token issuance
    console.log('User already holds 16plus_estimated claim');
    return;
  }

  // User is missing the claim; check if we can redirect
  if (!api.redirect.canRedirect()) {
    api.access.deny('Age verification required but redirect is not available');
    return;
  }

  // Redirect to Persona hosted UI for facial liveness inquiry
  // IMPORTANT: Use inquiry.withpersona.com (not inquire)
  const personaTemplateId = 'PERSONA_16PLUS_TEMPLATE_ID_PLACEHOLDER';
  const personaHostedUrl = 'https://inquiry.withpersona.com/verify';
  const auth0Domain = event.secrets.AUTH0_DOMAIN; // e.g., your-tenant.us.auth0.com
  const redirectUri = `https://${auth0Domain}/continue?state=${event.state}`;

  // Build the full URL with hyphenated query parameters
  // IMPORTANT: Parameters are hyphenated (inquiry-template-id, reference-id, redirect-uri)
  const personaUrlWithParams = personaHostedUrl + '?' +
    `inquiry-template-id=${encodeURIComponent(personaTemplateId)}&` +
    `reference-id=${encodeURIComponent(event.user.user_id)}&` +
    `redirect-uri=${encodeURIComponent(redirectUri)}`;

  api.redirect.sendUserTo(personaUrlWithParams);
};

exports.onContinuePostLogin = async (event, api) => {
  // This handler resumes after Persona redirects back to Auth0's /continue endpoint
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

    // Verify verification type is facial liveness (verification/selfie)
    // IMPORTANT: Only grant the claim if facial liveness verification was actually performed
    // Location: data.relationships.verifications[].type (only populated with ?include=verifications)
    const verifications = inquiryData.relationships?.verifications?.data || [];
    const hasSelfieLiveness = verifications.some(v => v.type === 'verification/selfie');
    
    if (!hasSelfieLiveness) {
      console.error(`No facial liveness verification found for inquiry ${inquiryId}`);
      api.redirect.sendUserTo('https://your-domain/statutory-restriction', {
        query: { reason: 'no_selfie_verification' }
      });
      return;
    }

    // Verification succeeded; write to app_metadata
    api.user.setAppMetadata('16plus_estimated', true);
    api.user.setAppMetadata('16plus_estimated_inquiry_id', inquiryId);
    api.user.setAppMetadata('16plus_estimated_date', new Date().toISOString());
    api.user.setAppMetadata('16plus_estimated_method', 'persona_facial');

    console.log(`Age verification successful for user ${event.user.user_id}; inquiry ${inquiryId}`);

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

**Result:** The Post-Login Action now executes for every user logging in. It will check the `16plus_estimated` claim and redirect to Persona if needed.

---

## Step 4: Configure Custom Claims (ACR, AMR, Custom Claim)

When a user successfully verifies with Persona, Auth0 must issue an ID token containing:

- **ACR claim:** `urn:kitsunekollective:auth:osa:16plus:estimated`
- **AMR claim:** `["facliv"]`
- **Custom claim:** `https://claims.kitsunekollective.demo/osa/16plus/estimated = true`

These are added via rules, policies, or the token enrichment settings. The simplest approach is to add them in a **Login flow Action** or a separate **Enrich Token Action** after the Persona verification completes.

### 4.1 Add Token Enrichment Code (Option A: Inline in the Same Action)

If you want to keep everything in one Action, add this code at the end of the `onContinuePostLogin` function (before the `catch` block closes) or in a separate Action:

```javascript
// Add custom claims and scopes for verified users
if (event.user.app_metadata && event.user.app_metadata.16plus_estimated) {
  // Set ACR and AMR claims
  api.idToken.setCustomClaim('acr', 'urn:kitsunekollective:auth:osa:16plus:estimated');
  api.idToken.setCustomClaim('amr', ['facliv']);

  // Set custom OSA compliance claim
  api.idToken.setCustomClaim('https://claims.kitsunekollective.demo/osa/16plus/estimated', true);

  // Ensure scopes are granted (if the request includes them)
  // Scopes are controlled by the application's permissions, but we can log for debugging
  console.log('Verified user; token will include community_lounge scopes');
}
```

### 4.2 Verify Scopes are Requested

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

After logging in successfully (or via a token inspection tool):

1. Inspect the ID token (e.g., via `https://jwt.io` — paste the token in the debugger)
2. Verify the payload contains:
   - `"acr": "urn:kitsunekollective:auth:osa:16plus:estimated"`
   - `"amr": ["facliv"]`
   - `"https://claims.kitsunekollective.demo/osa/16plus/estimated": true`
3. Verify the access token (if applicable) contains scopes:
   - `scope: "read:community_lounge write:community_lounge"` (plus any others)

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

### Issue: Token does not include ACR, AMR, or custom claims

**Possible causes:**
- Custom claim code is not in the Action (if you didn't add it in Step 4)
- The token type is not ID token (ACR/AMR/custom claims go in the ID token, not access token, by default)
- The application is not requesting the correct scopes

**Solution:**
1. Verify the `api.idToken.setCustomClaim()` calls are in the Action code
2. Check the ID token payload (not the access token) at `https://jwt.io`
3. Confirm the storefront is using the Next.js Auth0 SDK correctly and not stripping claims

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
