# Kitsune Kollectables

Kitsune Kollectables is a demonstration Anime and Pokémon retail and community web application showing how **Auth0 CIAM**, **Persona**, and **ConnectID** together deliver end-to-end compliance with Australia's **Online Safety Act 2021 (Cth)** (OSA).

The platform implements a 3-tier progressive access architecture that maximizes e-commerce conversion while enforcing statutory age-gating, zero-PII data retention, and defense-in-depth authorization across web routes, backend REST APIs, and Agentic AI Model Context Protocol (MCP) tool calls.

## Why this exists

Australia's OSA imposes distinct statutory duties depending on a service's functional purpose — not its domain:

- **Part 4A (s 63C–63D):** Age-restricted social media platforms must take reasonable steps to keep under-16s off social accounts, and (s 63DB) cannot mandate government/Digital ID without offering a non-government alternative.
- **Part 9 (s 107–108):** Class 2 (R18+) material must sit behind a Restricted Access System that verifies the user is 18+.
- **s 63F:** Any personal information collected for age verification must be destroyed after it has been used or disclosed for that purpose — verification systems can retain proof-of-verification, not the PII itself.

Non-compliance carries civil penalties: s 63D and s 63DB are each 60,000 penalty units ($364 per unit from 1 July 2026; up to 5 times that for a body corporate, so up to $109.2M), and a failure to destroy under s 63F is deemed an interference with privacy, with penalties under the Privacy Act's own provisions (for example s 13G for a serious interference, up to the greatest of $50M, 3 times the benefit, or 30% of adjusted turnover). These figures are the author's own research, not legal advice; see [docs/online-safety-act-summary.md](docs/online-safety-act-summary.md) for the sources, caveats and the full legal/regulatory briefing.

## Progressive access architecture

| Tier | Surface | OSA Classification | Age Gate | Verification |
| :--- | :--- | :--- | :--- | :--- |
| **0** | Public Storefront | Designated Internet Service (DIS) | None (all ages) | — |
| **1** | Community Fan Lounge | Age-Restricted Social Media Platform (Part 4A) | 16+ (s 63C/63D) | Non-government check via Persona / ConnectID |
| **2** | Collector's Vault | Class 2 Material (Part 9) | 18+ Restricted Access System (s 107/108) | High-assurance verification via Persona / ConnectID |

Users step up between tiers on demand — browsing the storefront is frictionless, and verification is only triggered when a user requests social features (Tier 1) or restricted content (Tier 2).

## How it works

1. Auth0 issues tokens carrying an `acr` claim from a custom URN namespace (`urn:kitsunekollective:auth:osa:*`) representing the verification level reached, plus `amr` and OAuth `scope`.
2. A Post-Login Action orchestrates step-up verification: when a route or MCP tool call requires a level the user hasn't reached, the Action redirects to Persona's Hosted UI (offering ConnectID and facial/document checks side by side, per s 63DB) and resumes the login flow once Persona confirms the result over a back-channel API call.
3. Only non-PII proof of verification (a boolean per level, an inquiry ID, method, and timestamp) is persisted in Auth0 `app_metadata` — raw biometrics and documents are destroyed by Persona/ConnectID after the check, in line with the s 63F destruction duty.
4. Next.js Edge Middleware and backend REST routes (`/api/lounge/*`, `/api/vault/*`) independently validate the JWT's scopes and claims — the UI never governs access on its own.
5. A standalone MCP server exposes agentic shopping tools with the same access control, returning OAuth 2.1 step-up challenges when an AI agent's token lacks the required scope/ACR.

Full architecture, diagrams, token schemas, and the MCP tool access-control matrix are in [docs/KitsuneKollective_PRD.md](docs/KitsuneKollective_PRD.md).

## Repository layout

```
/
├── auth0Tenant/     # Auth0 Deploy CLI tenant config, Actions, rules
├── storefront/      # Next.js App Router app (storefront, API routes, proxy/middleware)
└── docs/
    ├── KitsuneKollective_PRD.md        # Full product/architecture PRD
    ├── online-safety-act-summary.md    # OSA legal & regulatory briefing
    ├── solutionArchitecture.md         # Current cross-slice architecture and decision log
    ├── buildPlan.md                    # Slice sequencing, status, Definition of Done
    ├── multiAgentDesign.md             # Agent team design rationale
    ├── implementation/                 # Per-slice design notes, test plans and supporting notes
    └── blog/end-to-end-flow.mmd        # Mermaid sequence diagram of the 18+ step-up flow
```

## Documentation

- [Product Requirements Definition (PRD)](docs/KitsuneKollective_PRD.md) — architecture, token specs, ACR/AMR schema, MCP tool matrix, Inspector Panel
- [Online Safety Act Summary](docs/online-safety-act-summary.md) — statutory foundations, penalties, and official references
- [Solution Architecture](docs/solutionArchitecture.md) — the current durable architecture and decision log
- [Build Plan](docs/buildPlan.md) — what is built, what is open, per slice
- [`docs/implementation/`](docs/implementation/) — slice design notes, test plans, and the Auth0 and Persona setup notes
- [End-to-end flow diagram](docs/blog/end-to-end-flow.mmd) — Mermaid source for the step-up sequence

## Notes for people reusing this repo

This is a concept demo, not production code. Please read these before you reuse or deploy it.

### The demo-reset route

`storefront/app/api/demo-reset` (`POST /api/demo-reset`) is intentionally left in so other Solutions Engineers can reset the demo between runs. It clears the signed-in user's own 16+/18+ age-assurance records (or both) in Auth0 `app_metadata` through the Auth0 Management API, using a machine-to-machine (M2M) client, then sends the browser to a fresh login. How it behaves:

- It needs a signed-in session (401 otherwise); the user to reset always comes from the session, never from the request.
- It performs a same-origin check against `APP_BASE_URL` and expects a JSON body of exactly `{ "target": "16" | "18" | "all" }`.
- It returns `503 not_configured` when the Management credentials (`AUTH0_MGMT_CLIENT_ID`, `AUTH0_MGMT_CLIENT_SECRET`, with `AUTH0_DOMAIN`) are absent.

This is a demo convenience, left in on purpose for Solutions Engineers. It is not appropriate for an internet-facing production deployment, because it lets a signed-in user erase their own verification records. `/api/demo-reset` and the Management M2M client (`Identity Inspector Demo Reset`, used through `AUTH0_MGMT_CLIENT_ID` and `AUTH0_MGMT_CLIENT_SECRET`) must be removed, not just left unconfigured, before any real (non-demo) deployment. For a shared or public demo, omit the Management credentials so the route returns 503.

Two non-blocking hardening notes if you keep the route anywhere shared: the Origin check is skipped when the `Origin` header is absent or `APP_BASE_URL` is unset. The Management grant (`read:users`, `update:users`) is broader than the route needs.

### Demo-grade settings not to copy to production

- **Callback and logout URLs are localhost only** (`http://localhost:3000`). Replace them for your own environment.
- **The Storefront client in `auth0Tenant/clients/Kitsune Storefront.json` is configured for demo convenience.** At the time of writing it uses non-rotating refresh tokens (30-day absolute lifetime, with no idle expiry enforced), per-audience refresh-token policies for the Community and Vault APIs, and a broad `grant_types` list that includes `implicit`, `client_credentials`, the MFA grants, token exchange and CIBA, plus `allow_all_scopes` for OIDC. These values, together with the wildcard `https://*.withpersona.com` allowed and web origins, are copied faithfully from the live demo tenant and are demo-grade, not production guidance. A production client should enable refresh token rotation, set an idle lifetime, restrict origins, and grant only `authorization_code` and `refresh_token`.
- **`CATALOG_RELOAD_SECRET` is optional.** The catalog reload route returns 404 in production builds; outside production it is open unless you set the secret. Set it if your dev server is reachable by others.
- **Persona keys.** Use a Persona sandbox API key and sandbox inquiry templates for demos. Do not use production keys unless you intend to verify real people.
- **Deploying the tenant config.** `auth0Tenant/` is a Deploy CLI directory-format config that passes `a0deploy import --dry-run`; a real apply has not yet been verified. `a0deploy import` with `AUTH0_ALLOW_DELETE=false` is the supported deploy path. Keyword replacements (domain, Persona key and template IDs, `VAULT_MIN_LEVEL`) are set in the gitignored `auth0Tenant/.config.json`; see `auth0Tenant/example.config.json`.
- **Debug logging and other demo shortcuts.** The code carries `[debug]` log lines and demo-only behaviours; see [`docs/buildPlan.md`](docs/buildPlan.md) for the list of items to remove before any production use.

### referenceRepos is not part of this repo

`referenceRepos/` is gitignored and does not ship with this repository. Nothing in the build or docs depends on it. If you want the Auth0 sample code the project was informed by, clone [auth0-samples/auth0-ai-samples](https://github.com/auth0-samples/auth0-ai-samples) and [auth0-samples/auth0-fastmcp-fga](https://github.com/auth0-samples/auth0-fastmcp-fga) into `referenceRepos/` yourself.

### Local config files (never commit these)

Two config files are required locally and are gitignored. They hold secrets and must never be committed:

- `storefront/.env.local`: copy [`storefront/.env.example`](storefront/.env.example) and fill in your values.
- `auth0Tenant/.config.json`: copy [`auth0Tenant/example.config.json`](auth0Tenant/example.config.json) and fill in your Deploy CLI credentials, Persona API key and template IDs.

## Agent Team

This project uses a two-tier team of Claude Code sub-agents to manage the build. See [`docs/multiAgentDesign.md`](docs/multiAgentDesign.md) for the design rationale, [`docs/buildPlan.md`](docs/buildPlan.md) for the slice-by-slice build plan, and [`.claude/agents/`](.claude/agents/) for the agent definitions.
