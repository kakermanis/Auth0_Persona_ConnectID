# Kitsune Kollectables

Kitsune Kollectables is a demonstration Anime and Pokémon retail and community web application showing how **Auth0 CIAM**, **Persona**, and **ConnectID** together deliver end-to-end compliance with Australia's **Online Safety Act 2021 (Cth)** (OSA).

The platform implements a 3-tier progressive access architecture that maximizes e-commerce conversion while enforcing statutory age-gating, zero-PII data retention, and defense-in-depth authorization across web routes, backend REST APIs, and Agentic AI Model Context Protocol (MCP) tool calls.

## Why this exists

Australia's OSA imposes distinct statutory duties depending on a service's functional purpose — not its domain:

- **Part 4A (s 63C–63D):** Age-restricted social media platforms must take reasonable steps to keep under-16s off social accounts, and (s 63DB) cannot mandate government/Digital ID without offering a non-government alternative.
- **Part 9 (s 107–108):** Class 2 (R18+) material must sit behind a Restricted Access System that verifies the user is 18+.
- **s 63F:** Any personal information collected for age verification must be destroyed immediately after the check completes — verification systems can retain proof-of-verification, not the PII itself.

Non-compliance carries statutory penalties up to $54.6M AUD (s 63D / s 63DB) and up to $50M AUD or 30% of turnover under the Privacy Act (s 63F). See [docs/online-safety-act-summary.md](docs/online-safety-act-summary.md) for the full legal/regulatory briefing.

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
3. Only non-PII proof of verification (a boolean per level, an inquiry ID, method, and timestamp) is persisted in Auth0 `app_metadata` — raw biometrics and documents are destroyed by Persona/ConnectID immediately after the check, satisfying s 63F.
4. Next.js Edge Middleware and backend REST routes (`/api/lounge/*`, `/api/vault/*`) independently validate the JWT's scopes and claims — the UI never governs access on its own.
5. A standalone MCP server exposes agentic shopping tools with the same access control, returning OAuth 2.1 step-up challenges when an AI agent's token lacks the required scope/ACR.

Full architecture, diagrams, token schemas, and the MCP tool access-control matrix are in [docs/KitsuneKollective_PRD.md](docs/KitsuneKollective_PRD.md).

## Repository layout

```
/
├── auth0Tenant/     # Auth0 Deploy CLI tenant config, Actions, rules
├── storefront/       # Next.js App Router monorepo (storefront, MCP server, middleware)
└── docs/
    ├── KitsuneKollective_PRD.md        # Full product/architecture PRD
    └── online-safety-act-summary.md    # OSA legal & regulatory briefing
```

## Documentation

- [Product Requirements Definition (PRD)](docs/KitsuneKollective_PRD.md) — architecture, token specs, ACR/AMR schema, MCP tool matrix, Inspector Panel
- [Online Safety Act Summary](docs/online-safety-act-summary.md) — statutory foundations, penalties, and official references

## Agent Team

This project uses a two-tier team of Claude Code sub-agents to manage the build. See [`docs/multiAgentDesign.md`](docs/multiAgentDesign.md) for the design rationale, [`docs/buildPlan.md`](docs/buildPlan.md) for the slice-by-slice build plan, and [`.claude/agents/`](.claude/agents/) for the agent definitions.
