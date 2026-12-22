# **Product Requirements Definition (PRD): Kitsune Kollectables**

**Owner:** human-authored (project author). **Scope:** original product requirements and target architecture. Where `docs/solutionArchitecture.md` states a different current design, that document governs; this PRD is not edited to match.

> **Disclaimer:** This is a concept/demo requirements document, not a production specification, and the design it describes is not production-ready. The statutory references in it (including section numbers and penalty figures under the *Online Safety Act 2021* (Cth)) are the author's own personal research. They are not legal advice and are not authoritative, and they must be independently confirmed by the reader against the legislation itself and with a qualified legal adviser; the figures in Section 1 were checked against the Federal Register of Legislation on 2026-12-22 (see Sources at the end of this document), but that check was not made by a lawyer and the law may since have changed. Statements about compliance describe the intent of the demo, not a legal conclusion. This document does not represent the views of, and is not endorsed by, any employer, vendor (including Auth0, Persona or ConnectID) or regulator.

## **1. Executive Summary & Statutory Regulatory Matrix**

Kitsune Kollectables is a high-performance Anime and Pokémon retail and community web application engineered to demonstrate how **Auth0 CIAM**, **Persona**, and **ConnectID** deliver end-to-end compliance with Australia's **Online Safety Act 2021 (Cth)** (OSA). The platform implements a 3-tier progressive access architecture to maximize e-commerce conversion while enforcing statutory age-gating, zero-PII data retention, and defense-in-depth authorization across web routes, backend REST APIs, and Agentic AI Model Context Protocol (MCP) tool calls.

```mermaid
flowchart TD
    T0["**PUBLIC STOREFRONT (Tier 0)**
    Function: Public Catalog (Books, Plushies, Booster Packs)
    OSA Classification: Designated Internet Service (DIS) - Business
    Access: Public / All Ages (Frictionless Browsing)"]

    T1["**COMMUNITY FAN LOUNGE (Tier 1)**
    Function: User Profiles, Social Feed, Trading Decklists, Messaging
    OSA Classification: Age-Restricted Social Media Platform (Part 4A)
    Age Gate: 16+ Minimum Age (Section 63C / 63D)
    Method: Non-Government Alternative Check (Persona / ConnectID)"]

    T2["**COLLECTOR'S VAULT (Tier 2)**
    Function: R18+ Japanese Games, Uncut Media & Adult Collectibles
    OSA Classification: Class 2 Material (Part 9 - Restricted Access)
    Age Gate: 18+ Restricted Access System (class 2 material defined in s 107; system declared under s 108(1), Declaration 2022)
    Method: High-Assurance Verification (Persona / ConnectID)"]

    T0 -->|"Step-Up Auth: User Requests Social Features"| T1
    T1 -->|"Step-Up Auth: User Requests R18+ Media Access"| T2
```

### **Statutory Regulatory Mapping Matrix**

| Regulatory Provision | Statutory Trigger | Architecture & UX Implementation | Statutory Penalty Risk |
| :---- | :---- | :---- | :---- |
| **Part 4A, s 63D** | Minimum age requirement (16+) for social media services | Step-up auth gates Tier 1 (Lounge) behind 16+ verification via Auth0 Post-Login Action. | Up to **$109.2M AUD** for a body corporate (300,000 units, being 5 x 60,000; $21.84M otherwise; $364 per penalty unit): [verified figures](online-safety-act-summary.md#4-legal-regulatory--commercial-impact-summary) |
| **Part 4A, s 63DB** | Prohibition on collecting government-issued ID, or using an accredited Digital ID service, for s 63D age assurance, unless reasonable alternative means (not involving either) are provided (s 63DB(1)-(2)) | Direct redirect to Persona Hosted UI offering side-by-side selection of ConnectID (Bank ID) and Persona Facial Estimation. | Up to **$109.2M AUD** for a body corporate (300,000 units; 60,000 units = $21.84M otherwise): [verified figures](online-safety-act-summary.md#4-legal-regulatory--commercial-impact-summary) |
| **Part 4A, s 63F** | Destruction of age verification personal information after it has been used or disclosed for the permitted purpose (s 63F(3)(a)) | Auth0 stores zero raw PII. `app_metadata` persists strictly boolean flags, Inquiry IDs, methods, and timestamps. | Deemed interference with privacy (s 63F(3)(b)); under Privacy Act s 13G (serious), a body corporate faces the greatest of **$50M AUD**, 3 x benefit, or 30% of adjusted turnover (if the benefit cannot be determined); otherwise s 13H, 2,000 units: [verified figures](online-safety-act-summary.md#4-legal-regulatory--commercial-impact-summary) |
| **Part 9, s 108** | Class 2 Material (R18+): s 107 defines the material; s 108(1) lets the Commissioner declare restricted access systems (Declaration 2022); the obligation to restrict access arises from a remedial notice (s 119) or the registered Age-Restricted Material Codes | Step-up auth gates Tier 2 (Vault) behind high-assurance 18+ verification check. | Section 108 itself carries no penalty. Failing a Commissioner direction to comply with a code (s 143(2)) or breaching an industry standard (s 146(1)): 60,000 units, up to **$109.2M AUD** for a body corporate; non-compliance with a remedial notice (s 121): 6,000 units: [verified figures](online-safety-act-summary.md#4-legal-regulatory--commercial-impact-summary) |

## **2. High-Level Component Architecture & User Story Mapping**

### **Component Integration Diagram**

```mermaid
flowchart TD
    User["Kitsune User<br/>(Browser / AI Agent)"]

    subgraph NextApp["NEXT.JS MONOREPO APP ROUTER (/storefront)"]
        direction TB
        subgraph Tiers[" "]
            direction LR
            Tier0["Tier 0<br/>Public Store"]
            Tier1["Tier 1<br/>Community Lounge"]
            Tier2["Tier 2<br/>Vault"]
        end
        MW["Next.js Middleware Edge Guard<br/>(Session Refresh & Dynamic Scope Check)"]
        Inspector["Slide-Out Inspector Panel<br/>(React Context: Decoded JWT + Statutory Matrix)"]
        Tiers --> MW --> Inspector
    end

    subgraph Auth0["AUTH0 CIAM TENANT (/auth0Tenant)"]
        direction TB
        Action["Auth0 Post-Login Action<br/>(Age Verification Orchestrator)"]
        Persona["Persona Hosted UI<br/>(inquire.withpersona.com)<br/>- ConnectID (Bank Identity Wallet)<br/>- Facial Age Estimation / Doc Check"]
        Action -->|"3. Direct Browser Redirect"| Persona
        Persona -->|"4. Back-Channel API Check<br/>GET /api/v1/inquiries/{id}"| Action
    end

    MCP["STANDALONE AGENTIC MCP SERVER<br/>(/storefront/mcp/server.ts)<br/>Ports: HTTP/SSE :3001<br/>Validates JWT Bearer Tokens, Scopes & AMR Array<br/>Responds with OAuth 2.1 Step-Up Challenges for Unverified AI Tool Calls"]

    User -->|"1. Navigate / Step-Up Request"| NextApp
    NextApp -->|"2. OIDC Authorize Request (acr_values, Scopes)"| Auth0
    Auth0 -->|"5. Post-Login Response"| NextApp
    Auth0 -->|"6. Issue Access/ID Tokens with ACR + AMR + Scopes"| MCP
```

### **User Story Blueprint: Single Progressive Journey**

* **Story 1 (Frictionless Onboarding - Tier 0):** As an unregistered or newly registered user, I can browse the store, view plushies, and add Pokémon cards to my cart without undergoing age verification.
* **Story 2 (Social Step-Up - Tier 1):** As a registered user attempting to enter the Community Fan Lounge (`/lounge`), I am seamlessly redirected via Auth0 Action to Persona's Hosted UI. I complete a non-government facial age estimation check, receive the `16plus:estimated` claim, and am returned to the Lounge with `read:community_lounge` permissions.
* **Story 3 (Restricted Content Step-Up - Tier 2):** As a user in the Lounge attempting to access the R18+ Collector's Vault (`/vault`), I am prompted for higher-assurance verification. I select ConnectID, authenticate via my Australian bank app, and receive the `18plus:verified` claim alongside `access:collectors_vault` scope.
* **Story 4 (Statutory Rejection Handling):** As an underage user who fails age estimation, I am redirected to `/statutory-restriction`, which presents a plain-language explanation of Online Safety Act compliance and options to return to Tier 0 or re-verify using an alternative non-government method.
* **Story 5 (Agentic AI Step-Up Shopping):** As an AI assistant using the Kitsune MCP Server, when I attempt to execute the `purchase_r18_vault_item` tool without an elevated token, the server responds with an OAuth 2.1 step-up challenge, prompting the client to launch a browser window for user verification.

## **3. Monorepo Topology & Deployment Layout**

The repository is structured as a single monorepo separating Auth0 tenant configuration scripts from storefront application code.

```
/
├── auth0Tenant/                       # Auth0 Deploy CLI configuration repository
│   ├── tenant.yaml                    # Master tenant settings definition
│   ├── actions/                       # Individual JS script files for deployment
│   │   └── age-verification-action.js # Post-Login Action source code
│   └── rules/                         # Legacy rules (if applicable)
│
└── storefront/                        # Next.js App Router Monorepo Root (No /src)
    ├── app/                           # Next.js App Router Page Routes
    │   ├── layout.tsx                 # Root layout wrapping InspectorProvider
    │   ├── page.tsx                   # Tier 0 Public Storefront
    │   ├── lounge/                    # Tier 1 Community Fan Lounge routes
    │   ├── vault/                     # Tier 2 Collector's Vault routes
    │   ├── statutory-restriction/     # Statutory Access Rejection Interstitial
    │   └── api/                       # Storefront REST API Endpoints
    │       ├── auth/                  # Auth0 Next.js SDK handlers
    │       └── audit-trace/           # Telemetry API for Inspector Panel
    ├── components/                    # React UI Components
    │   ├── InspectorDrawer.tsx        # Slide-Out Telemetry & Compliance Inspector
    │   └── TierCard.tsx               # Access-gated feature cards
    ├── lib/                           # Shared Domain Logic & Auth Mechanics
    │   ├── auth/                      # JWT claim decoders & SDK configuration
    │   └── store/                     # Shared catalog data and inventory models
    ├── mcp/                           # Model Context Protocol Server
    │   └── server.ts                  # FastMCP Standalone Node process (Port 3001)
    ├── middleware.ts                  # Next.js Edge Protection & Route Guards
    └── package.json                   # Dependencies & Monorepo scripts
```

## **4. Auth0 + Persona + ConnectID Integration Architecture**

### **4.1 Post-Login Auth0 Action Workflow**

1. **Trigger:** Auth0 Post-Login Action intercepts incoming authentication transactions.
2. **Evaluation:** Checks requested `event.transaction.acr_values` against existing claims stored in `event.user.app_metadata`.
3. **Redirect Handoff:** If missing required verification:
   * Selects the target Persona Template ID (`itm_tier1_16plus` vs `itm_tier2_18plus`).
   * Executes `api.redirect.sendUserTo('https://inquire.withpersona.com/verify', { query: { template_id, reference_id: event.user.user_id } })`.
4. **Resumption & Back-Channel Validation:**
   * Persona returns browser to `https://{yourAuth0Domain}/continue?state={state}&inquiry_id=inq_12345`.
   * Auth0 Action executes `onContinuePostLogin`.
   * Action issues a secure back-channel HTTP GET request to Persona's REST API (`https://withpersona.com/api/v1/inquiries/inq_12345`) using `event.secrets.PERSONA_API_KEY`.
   * Verifies inquiry status is `completed`.

### **4.2 Statutory Zero-PII Persistence Model (Section 63F)**

Raw PII (biometrics, government documents, full names, date of birth) is destroyed immediately by Persona/ConnectID post-verification. Auth0 stores strictly non-PII transaction references inside `app_metadata`, keyed per ACR level (not per tier) so each of the three levels in [5.1](#51-acr--amr-schema-standards) — `16plus_estimated`, `16plus_verified`, `18plus_verified` — has its own independent verification record:

```json
{
  "16plus_estimated": true,
  "16plus_estimated_inquiry_id": "inq_9KxL2pQv8Z",
  "16plus_estimated_date": "2026-09-15T10:00:00Z",
  "16plus_estimated_method": "persona_facial",
  "16plus_verified": false,
  "16plus_verified_inquiry_id": null,
  "16plus_verified_date": null,
  "16plus_verified_method": null,
  "18plus_verified": true,
  "18plus_verified_inquiry_id": "inq_3M7nP9wR1Y",
  "18plus_verified_date": "2026-09-15T10:05:00Z",
  "18plus_verified_method": "connect_id"
}
```

Each key is named directly after its ACR level (`16plus_estimated`, `16plus_verified`, `18plus_verified`), so the Post-Login Action resolves an incoming `acr_values` request by reading the matching boolean — e.g. `urn:kitsunekollective:auth:osa:16plus:estimated` maps to `16plus_estimated` — independent of the other two levels. Passing a higher level (`18plus_verified`) does not automatically set a lower one (`16plus_verified`): each level is verified and stored independently, since Persona/ConnectID may use different check types (AMR) per level.

## **5. Token Specification, ACR/AMR Schemas & API Defense-in-Depth**

### **5.1 ACR & AMR Schema Standards**

* **Base URN Namespace:** `urn:kitsunekollective:auth:osa:`
* **Policy ACR URNs:**
  * `urn:kitsunekollective:auth:osa:16plus:estimated` (Tier 1 Low-Friction / Facial Estimation)
  * `urn:kitsunekollective:auth:osa:16plus:verified` (Tier 1 High-Confidence Proof)
  * `urn:kitsunekollective:auth:osa:18plus:verified` (Tier 2 Mandatory Hard Verification)
* **Standardized AMR Array Values:**
  * `["facial_liveness"]` (Persona Facial Age Estimation)
  * `["id_document", "facial_liveness"]` (Persona Document Verification)
  * `["connect_id", "bank_id"]` (ConnectID Bank-Backed Identity Flow)

### **5.2 Decoded JWT Sample Payload**

```json
{
  "iss": "https://auth.kitsunekollective.demo/",
  "sub": "auth0|66df1234abcd5678ef90",
  "aud": "https://api.kitsunekollective.demo",
  "exp": 1773532800,
  "iat": 1773446400,
  "acr": "urn:kitsunekollective:auth:osa:18plus:verified",
  "amr": [
    "connect_id",
    "bank_id"
  ],
  "scope": "openid profile email read:community_lounge write:community_lounge access:collectors_vault",
  "https://claims.kitsunekollective.demo/osa/16plus/estimated": true,
  "https://claims.kitsunekollective.demo/osa/16plus/verified": true,
  "https://claims.kitsunekollective.demo/osa/18plus/verified": true
}
```

#### **Why `scope` and the namespaced claims are both present**

At a glance, `scope` (`read:community_lounge write:community_lounge access:collectors_vault`) and the three `osa/*` boolean claims look redundant — both seem to say "the user can access X." They are kept separate deliberately, because they answer different questions and are validated by different layers:

* **`scope` is an authorization grant.** It is the OAuth 2.0-defined mechanism for expressing what the access token's bearer is permitted to *do* against the resource server, per [RFC 6749 §3.3](https://www.rfc-editor.org/rfc/rfc6749#section-3.3). API middleware should check `scope` alone to authorize a request — this is exactly the pattern in [5.3](#53-api-middleware-defense-in-depth), which returns `error="insufficient_scope"`.
* **The namespaced claims are assurance facts, not grants.** They record *which age-verification levels were actually satisfied*, independent of any resource being requested. `acr` (per [OIDC Core §2](https://openid.net/specs/openid-connect-core-1_0.html)) only ever reports the single Authentication Context Class Reference reached by the *current* authentication event. Because a user can hold multiple verification levels concurrently (e.g. both `16plus_verified` and `18plus_verified` from the [4.2](#42-statutory-zero-pii-persistence-model-section-63f) `app_metadata` model), `acr` alone can't expose that — the per-level claims can. Auth0's [Create Custom Claims](https://auth0.com/docs/secure/tokens/json-web-tokens/create-custom-claims) guidance requires exactly this collision-resistant URL-namespaced shape for claims like these, per the "Private Claim Names" convention in [RFC 7519 §4.3](https://www.rfc-editor.org/rfc/rfc7519.html#section-4.3).

Collapsing them into `scope` would conflate "was 18+ verified" (a durable, re-checkable record of the verification outcome, retained as non-PII under the s 63F destruction duty) with "is this token allowed to call this endpoint right now" (a token-lifetime grant). Keeping them separate lets the Inspector Panel's Tab 2 Statutory Compliance Matrix ([Section 7](#7-slide-out-inspector--telemetry-panel)) demonstrate regulatory compliance directly from verifiable claims, without relying on `scope` — which can be re-derived, narrowed, or omitted per API call and is not itself evidence of statutory age verification.

### **5.3 API Middleware Defense-in-Depth**

Both backend REST routes (`/api/lounge/*`, `/api/vault/*`) and Next.js Edge Middleware validate incoming JWT Bearer tokens independently of UI state. If a request lacks required scopes or claims, the API returns:

```http
HTTP/1.1 401 Unauthorized
WWW-Authenticate: Bearer error="insufficient_scope", scope="access:collectors_vault", acr_values="urn:kitsunekollective:auth:osa:18plus:verified"
```

## **6. Standalone MCP AI Shopping Server Architecture**

The Model Context Protocol (MCP) server runs as an independent Node.js process (`/storefront/mcp/server.ts` on port 3001) exposing agentic shopping tools.

### **MCP Tool Access Control Matrix**

| MCP Tool Name | Required Scope | Required ACR | Behavior on Authorization Failure |
| :---- | :---- | :---- | :---- |
| `search_catalog` | None | None | Public access (Tier 0). Returns product list. |
| `get_lounge_posts` | `read:community_lounge` | `16plus:estimated` or `16plus:verified` | Returns OAuth 2.1 step-up challenge error with login URL. |
| `post_lounge_message` | `write:community_lounge` | `16plus:verified` | Returns step-up challenge requiring high-confidence verification. |
| `purchase_r18_item` | `access:collectors_vault` | `18plus:verified` | Returns step-up challenge. Client opens browser verification pop-up. |

## **7. Slide-Out Inspector & Telemetry Panel**

The storefront includes a persistent slide-out Inspector Drawer managed by a global React context (`InspectorProvider`), allowing live sales demonstration of regulatory claims and token mechanics.

### **Inspector Panel Features**

* **Tab 1: Decoded JWT Inspector:** Displays live, color-coded JSON decoding of standard claims (`iss`, `sub`, `exp`), custom claims (`https://claims.kitsunekollective.demo/*`), `acr` URN, `amr` array, and granted scopes.
* **Tab 2: Statutory Compliance Matrix:** Dynamically maps the user's currently active route to active legal obligations under Australia's Online Safety Act 2021:
  * Shows **Section 63D** compliance status when visiting `/lounge`.
  * Shows **Section 63DB** compliance status by displaying non-government alternative rights.
  * Shows **Section 63F** compliance verification proving zero raw PII is retained in local storage, cookies, or Auth0 metadata.
  * Shows the Restricted Access System status (s 108(1) declaration) when visiting `/vault`.

## **Sources**

The statutory figures and section references in Section 1 (penalty-unit value of $364 from 1 July 2026, penalty units for ss 63D, 63DB, 143, 146 and 121, the Privacy Act ss 13G and 13H maxima, and the current *Online Safety Act 2021* compilation C2026C00552) were verified against the Federal Register of Legislation and eSafety on 2026-12-22. The citations, URLs and arithmetic are kept in one place, [docs/online-safety-act-summary.md, Section 6 (Sources)](online-safety-act-summary.md#6-sources-and-statutory-references), and are not repeated here.
