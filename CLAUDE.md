## Agent Team

The following sub-agents are defined in `.claude/agents/`. Delegate implementation work to them — do not implement directly in the main session. See [`docs/multiAgentDesign.md`](docs/multiAgentDesign.md) for the design rationale and [`docs/buildPlan.md`](docs/buildPlan.md) for slice sequencing and status.

### Tier 1 — Strategic

| Agent | File | Purpose |
|---|---|---|
| project-owner | `.claude/agents/strategic/project-owner.md` | Sequences the backlog and slices, coordinates all agents |
| solution-architect | `.claude/agents/strategic/solution-architect.md` | Cross-specialist technical authority, resolves disagreements |
| osa-compliance-specialist | `.claude/agents/strategic/osa-compliance-specialist.md` | Translates OSA statute into acceptance criteria and sign-off |
| oauth-oidc-jwt-specialist | `.claude/agents/strategic/oauth-oidc-jwt-specialist.md` | Protocol/standards authority for ACR/AMR/scope/JWT |
| testing-strategist | `.claude/agents/strategic/testing-strategist.md` | TDD strategy and test-completeness gating |
| pokemon-anime-content-specialist | `.claude/agents/strategic/pokemon-anime-content-specialist.md` | Content authenticity and tier classification |

### Tier 2 — Implementation

| Agent | File | Purpose |
|---|---|---|
| storefront-engineer | `.claude/agents/implementation/storefront-engineer.md` | Next.js storefront UI, API routes, middleware |
| mcp-server-engineer | `.claude/agents/implementation/mcp-server-engineer.md` | FastMCP standalone server, agentic tool access control |
| auth0-specialist | `.claude/agents/implementation/auth0-specialist.md` | Auth0 tenant config, Post-Login Actions, token issuance |
| persona-specialist | `.claude/agents/implementation/persona-specialist.md` | withpersona.com integration |
| connectid-specialist | `.claude/agents/implementation/connectid-specialist.md` | ConnectID integration |
| deployment-manager | `.claude/agents/implementation/deployment-manager.md` | Deployment across all stacks |
